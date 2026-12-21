import { registerVoiceNotes } from './voice-notes.ts'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { CALL } from '../../../../packages/shared/src/config/call.ts'
import { dialTarget, generateId } from '../../../../packages/shared/src/nomino-id.ts'
import { getSession, issueWsTicket } from '../auth/index.ts'
import { getPrivyWallets, privyConfigured } from '../auth/privy.ts'
import { pushKey, validPushEndpoint } from './push.ts'
import { config } from '../config.ts'
import { db, kv, rateLimited } from '../db/index.ts'
import { parseCookies } from '../http/routes.ts'
import { usernameProblem } from '../ledger/users.ts'
import { registerHttpSignaling } from './http-signaling.ts'
import { ensureIdentity } from './identity.ts'

export const profileSelect = 'id,nomino_id,handle,display_name,email,rate_per_second,rate_confirmed,address,avatar_url,incoming_policy'
export function publicRate(row: { rate_per_second: string | null }) {
  return row.rate_per_second ?? String(CALL.DEFAULT_RATE_PER_SECOND)
}
export async function resolveTarget(input: string, guest?: string) {
  const trimmed = input.trim()
  const target =
    dialTarget(trimmed) ??
    (/^[a-z0-9_]{3,20}$/i.test(trimmed) ? dialTarget('@' + trimmed) : null)
  if (!target) return null
  const byHandle = target.startsWith('@')
  if (!byHandle && guest) {
    const { rows } = await db().query(`select u.id,p.alias as nomino_id,true as temporary,
      u.incoming_policy,u.rate_confirmed from web_passes p join users u on u.id=p.owner
      where p.alias=$1 and p.guest=$2 and not p.revoked and p.expires_at>now()`, [target, guest])
    if (rows[0]) return rows[0]
  }
  return (
    (
      await db().query(
        `select ${profileSelect} from users where ${byHandle ? 'lower(handle)=lower($1)' : 'nomino_id=$1'}`,
        [byHandle ? target.slice(1) : target],
      )
    ).rows[0] ?? null
  )
}

async function visiblePresence(owner: string, viewer: string) {
  const { rows } = await db().query('select kind from web_relations where owner=$1 and peer=$2', [owner, viewer])
  return rows.some(r => r.kind === 'contact') && !rows.some(r => r.kind === 'block') &&
    (await kv().exists(`presence:${owner}`)) > 0
}

export async function registerWeb(app: FastifyInstance) {
  app.get('/web/config', () => ({privyAppId: config.privy.appId ?? ''}))
  async function signed(req: FastifyRequest, _reply: FastifyReply) {
    const session = await getSession(parseCookies(req.headers.cookie)[config.cookieName])
    if (!session) throw Object.assign(Error('unauthorized'), { statusCode: 401 })
    if (await rateLimited('web', session.userId, 240, 60))
      throw Object.assign(Error('rate-limited'), { statusCode: 429 })
    _reply.header('Cache-Control','private, no-store')
    req.session = session
  }
  registerHttpSignaling(app, signed)
  registerVoiceNotes(app, signed)
  app.put('/web/android-push', { preHandler: signed }, async (req, reply) => {
    const input = z.object({
      device: z.uuid(), token: z.string().regex(/^[A-Za-z0-9_:.-]{32,2048}$/).nullable(),
    }).strict().safeParse(req.body)
    if (!input.success) return reply.code(400).send({ error: 'invalid-token' })
    const { device, token } = input.data
    const owner = req.session!.userId
    if (token === null) {
      await db().query('delete from android_push where owner=$1 and device=$2', [owner, device])
      return { registered: false }
    }
    if (await rateLimited('push-registration', owner, 10, 60)) return reply.code(429).send({ error: 'rate-limited' })
    await db().query('delete from android_push where token=$1 and (owner<>$2 or device<>$3)', [token, owner, device])
    await db().query(`insert into android_push(owner,device,token) values($1,$2,$3)
      on conflict(owner,device) do update set token=excluded.token, updated_at=now()`, [owner, device, token])
    await db().query(`delete from android_push where owner=$1 and token in (
      select token from android_push where owner=$1 order by updated_at desc,token offset $2)`,
      [owner, config.maxPushSubscriptions])
    return { registered: true }
  })
  app.post('/web/voice-pass', { preHandler: signed }, async (req, reply) => {
    const parsed = z.discriminatedUnion('action', [
      z.object({ action:z.literal('issue'), target:z.string().max(40), free:z.literal(true),
        seconds:z.int().min(60).max(86400) }).strict(),
      z.object({ action:z.literal('revoke'), alias:z.string().regex(/^\d{12}$/) }).strict(),
    ]).safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({error:'bad-request'})
    const uid=req.session!.userId
    const data=parsed.data
    if (data.action==='revoke') {
      await db().query('update web_passes set revoked=true where owner=$1 and alias=$2',[uid,data.alias])
      return {ok:true}
    }
    if (await rateLimited('issue-pass',uid,10,3600)) return reply.code(429).send({error:'rate-limited'})
    const guest=await resolveTarget(data.target)
    if (!guest || guest.id===uid) return reply.code(404).send({error:'unavailable'})
    const { rows } = await db().query(`with reserved as (
      insert into nomino_ids(id) values($1) on conflict do nothing returning id)
      insert into web_passes(alias,owner,guest,expires_at)
      select id,$2,$3,now()+$4*interval '1 second' from reserved returning alias,expires_at`,
      [generateId(),uid,guest.id,data.seconds])
    if(!rows[0]) return reply.code(409).send({error:'retry'})
    return {alias:rows[0].alias,expiresAt:rows[0].expires_at}
  })
  app.put('/web/incoming', { preHandler: signed }, async (req, reply) => {
    const parsed = z.object({ policy: z.enum(['everyone','contacts','nobody']) }).strict().safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: 'invalid-policy' })
    await db().query('update users set incoming_policy=$2 where id=$1', [req.session!.userId, parsed.data.policy])
    return parsed.data
  })
  app.post('/web/ticket', { preHandler: signed }, async (req, reply) => {
    const result = z.object({ device: z.uuid() }).strict().safeParse(req.body)
    if (!result.success) return reply.code(400).send({ error: 'invalid-device' })
    return { ticket: await issueWsTicket(req.session!.userId + '/' + result.data.device) }
  })
  app.get('/web/push-key', { preHandler: signed }, async () => ({ key: pushKey }))
  app.put('/web/push', { preHandler: signed }, async (req, reply) => {
    const r = z
      .object({
        endpoint: z.string().max(2048),
        keys: z
          .object({
            auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
            p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
          })
          .strict(),
      })
      .strict()
      .safeParse(req.body)
    if (!pushKey || !r.success || !validPushEndpoint(r.data.endpoint))
      return reply.code(400).send({ error: 'invalid-subscription' })
    const owner = req.session!.userId
    const client = await db().connect()
    try {
      await client.query('begin')
      await client.query('select id from users where id=$1 for update', [owner])
      const saved = await client.query(
        `insert into web_push(owner,endpoint,keys) values($1,$2,$3)
         on conflict(endpoint) do update set keys=excluded.keys,last_used_at=now()
         where web_push.owner=excluded.owner returning endpoint`,
        [owner, r.data.endpoint, r.data.keys],
      )
      if (saved.rowCount) {
        // Retire the oldest devices first, including excess registrations from before the cap.
        await client.query(
          `delete from web_push where owner=$1 and endpoint in (
           select endpoint from web_push where owner=$1 order by (endpoint=$2) desc,last_used_at desc,endpoint
           offset $3)`, [owner, r.data.endpoint, config.maxPushSubscriptions],
        )
      }
      await client.query('commit')
      if (!saved.rowCount) return reply.code(409).send({ error: 'refresh-subscription' })
    } catch (error) {
      await client.query('rollback')
      throw error
    } finally {
      client.release()
    }
    return { ok: true }
  })
  app.post('/web/push/unsubscribe', { preHandler: signed }, async (req, reply) => {
    const input = z.object({ endpoint: z.string().max(2048) }).strict().safeParse(req.body)
    if (!input.success) return reply.code(400).send({ error: 'invalid-subscription' })
    await db().query('delete from web_push where owner=$1 and endpoint=$2', [req.session!.userId, input.data.endpoint])
    return { ok: true }
  })
  app.get('/web/creator/:handle', async (req, reply) => {
    if (await rateLimited('creator', req.ip, 60, 60)) return reply.code(429).send({ error: 'rate-limited' })
    const name = (req.params as { handle: string }).handle
    if (usernameProblem(name)) return reply.code(404).send({ error: 'not-found' })
    const p = await resolveTarget('@' + name)
    if (!p?.rate_confirmed || p.incoming_policy !== 'everyone') return reply.code(404).send({ error: 'not-found' })
    return {
      handle: p.handle,
      displayName: p.display_name,
      ratePerSecond: publicRate(p),
      isDefault: p.rate_per_second === null,
    }
  })
  app.get('/web/lookup/:target', { preHandler: signed }, async (req) => {
    const raw = ((req.params as { target: string }).target ?? '').trim()
    const peer = await resolveTarget(raw,req.session!.userId)
    if (!peer) return { exists: false }
    if (!peer.nomino_id || !/^\d{12}$/.test(peer.nomino_id)) {
      peer.nomino_id = await ensureIdentity(peer.id)
    }
    const uid = req.session!.userId
    if (peer.id === uid) {
      return {
        exists: true,
        isSelf: true,
        nominoId: peer.nomino_id,
        handle: peer.handle,
        displayName: peer.display_name,
        avatarUrl: peer.avatar_url ?? null,
        ratePerSecond: publicRate(peer),
        isDefault: peer.rate_per_second === null,
        isContact: false,
        online: true,
      }
    }
    const rels = await db().query<{ kind: string }>(
      'select kind from web_relations where owner=$1 and peer=$2',
      [peer.id, uid],
    )
    if (rels.rows.some((r) => r.kind === 'block')) return { exists: false }
    const myContacts = await db().query<{ ok: number }>(
      "select 1 as ok from web_relations where owner=$1 and peer=$2 and kind='contact' limit 1",
      [uid, peer.id],
    )
    const isMyContact = myContacts.rows.length > 0
    const isContact = rels.rows.some((r) => r.kind === 'contact')
    if (peer.incoming_policy==='nobody' || (peer.incoming_policy==='contacts' && !isContact && !peer.temporary))
      return {exists:false}
    if (peer.temporary) return { exists:true, isSelf:false, nominoId:peer.nomino_id, handle:null,
      displayName:null, avatarUrl:null, ratePerSecond:'0', isDefault:false,
      isContact:true, isMyContact:false, online:false }
    const online = isContact && (await kv().exists(`presence:${peer.id}`)) > 0
    return {
      exists: true,
      isSelf: false,
      nominoId: peer.nomino_id,
      handle: peer.handle,
      displayName: peer.display_name,
      avatarUrl: peer.avatar_url ?? null,
      ratePerSecond: isContact ? '0' : publicRate(peer),
      isDefault: !isContact && peer.rate_per_second === null,
      isContact,
      isMyContact,
      online,
    }
  })

  app.put('/web/avatar', { bodyLimit: 512 * 1024, preHandler: signed }, async (req, reply) => {
    const body = z
      .object({
        avatarUrl: z
          .string()
          .max(350_000)
          .refine(
            (v) => /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) || /^https:\/\/.{4,2040}$/.test(v),
            'invalid-avatar',
          )
          .nullable(),
      })
      .strict()
      .safeParse(req.body)
    if (!body.success) return reply.code(400).send({ error: 'invalid-avatar' })
    await db().query('update users set avatar_url=$2 where id=$1', [req.session!.userId, body.data.avatarUrl])
    return { ok: true }
  })

  app.get('/web/account', { preHandler: signed }, async (req) => {
    const uid = req.session!.userId
    await ensureIdentity(uid)
    const p = (await db().query(`select ${profileSelect}, privy_did from users where id=$1`, [uid])).rows[0]
    let email: string | null = p.email ?? null
    if (!email && p.privy_did && privyConfigured()) {
      const info = await getPrivyWallets(p.privy_did).catch(() => null)
      if (info?.email) {
        email = info.email
        await db().query('update users set email=$2 where id=$1', [uid, email]).catch(() => undefined)
      }
    }
    return {
      nominoId: p.nomino_id,
      handle: p.handle,
      displayName: p.display_name,
      email,
      ratePerSecond: p.rate_per_second,
      rateConfirmed: p.rate_confirmed,
      incomingPolicy: p.incoming_policy,
      address: p.address,
      avatarUrl: p.avatar_url ?? null,
    }
  })
  app.put('/web/account', { preHandler: signed }, async (req, reply) => {
    const body = z
      .object({
        handle: z.string().max(20),
        displayName: z.string().trim().max(CALL.DISPLAY_NAME_MAX),
        ratePerSecond: z
          .string()
          .regex(/^\d{1,12}$/)
          .nullable(),
      })
      .strict()
      .safeParse(req.body)
    if (!body.success) return reply.code(400).send({ error: 'invalid-profile' })
    const { handle, displayName, ratePerSecond } = body.data
    if (handle && usernameProblem(handle)) return reply.code(400).send({ error: 'invalid-username' })
    if (
      ratePerSecond &&
      (BigInt(ratePerSecond) < CALL.MIN_RATE_PER_SECOND || BigInt(ratePerSecond) > CALL.MAX_RATE_PER_SECOND)
    )
      return reply.code(400).send({ error: 'invalid-rate' })
    try {
      await db().query(
        'update users set handle=$2,display_name=$3,rate_per_second=$4,rate_confirmed=true where id=$1',
        [req.session!.userId, handle.toLowerCase() || null, displayName || null, ratePerSecond],
      )
    } catch (e) {
      if ((e as { code?: string }).code === '23505') return reply.code(409).send({ error: 'username-taken' })
      throw e
    }
    return { ok: true }
  })
  app.get('/web/recents', { preHandler: signed }, async (req) => {
    const uid = req.session!.userId
    const { rows } = await db().query(
      `select c.id, c.created_at as at,c.reason,c.active_at,c.ended_at,c.rate::text as rate,
      case when c.caller=$1 then 'outgoing' else 'incoming' end as direction,
      case when c.caller<>$1 then coalesce('@'||p.handle, p.nomino_id)
        when c.temporary or c.reason in ('no_answer','cancelled') then c.target
        else coalesce('@'||recipient.handle, recipient.nomino_id, c.target) end as peer,
      case when c.caller<>$1 then p.avatar_url when c.temporary or c.reason in ('no_answer','cancelled') then null else recipient.avatar_url end as peer_avatar,
      case when c.caller<>$1 then p.display_name when c.temporary or c.reason in ('no_answer','cancelled') then null else recipient.display_name end as peer_display_name
      from web_calls c join users p on p.id=c.caller left join users recipient on recipient.id=c.callee
      where (c.caller=$1 or c.callee=$1) and c.state='ended' order by c.created_at desc limit 100`,
      [uid],
    )
    return rows.map((r) => {
      const secs = r.active_at ? Math.max(0, Math.floor((+r.ended_at - +r.active_at) / 1000)) : 0
      // The gated v4 rail has no settlement receipts. Never infer charges from wall time.
      const amt = '0'
      return {
        id: r.id,
        at: r.at,
        peer: r.peer,
        peerDisplayName: r.peer_display_name ?? null,
        peerAvatarUrl: r.peer_avatar ?? null,
        direction: r.direction,
        reason: r.reason,
        seconds: secs,
        amount: amt,
      }
    })
  })
  app.get('/web/contacts', { preHandler: signed }, async (req) => {
    const { rows } = await db().query<{
      nominoId: string
      handle: string | null
      displayName: string | null
      avatarUrl: string | null
      peerId: string | null
    }>(
      `select distinct on (1)
        coalesce(u.nomino_id, l.target) as "nominoId",
        u.handle,
        u.display_name as "displayName",
        u.avatar_url as "avatarUrl",
        u.id::text as "peerId"
      from web_contact_labels l left join users u on u.id=l.peer where l.owner=$1 order by 1`,
      [req.session!.userId],
    )
    return Promise.all(
      rows.map(async (r) => ({
        nominoId: r.nominoId,
        handle: r.handle ?? null,
        displayName: r.displayName ?? null,
        avatarUrl: r.avatarUrl ?? null,
        online: r.peerId ? await visiblePresence(r.peerId, req.session!.userId) : false,
      })),
    )
  })
  app.put('/web/contacts', { preHandler: signed }, async (req, reply) => {
    const result = z
      .object({ target: z.string().max(40), remove: z.boolean().optional() })
      .strict()
      .safeParse(req.body)
    if (!result.success) return reply.code(400).send({ error: 'invalid-target' })
    const raw = result.data.target.trim()
    const target =
      dialTarget(raw) ?? (/^[a-z0-9_]{3,20}$/i.test(raw) ? dialTarget(`@${raw}`) : null)
    if (!target) return reply.code(400).send({ error: 'invalid-target' })
    const owner = req.session!.userId
    const peer = await resolveTarget(target)
    if (!result.data.remove) {
      if (!peer) return reply.code(404).send({ error: 'user-not-found' })
      const relation = await db().query('select kind from web_relations where owner=$1 and peer=$2',[peer.id,owner])
      if (relation.rows.some(r=>r.kind==='block') || peer.incoming_policy==='nobody' ||
          (peer.incoming_policy==='contacts' && !relation.rows.some(r=>r.kind==='contact')))
        return reply.code(404).send({error:'user-not-found'})
      if (peer.id === owner) return reply.code(400).send({ error: 'self-contact' })
      if (!peer.nomino_id || !/^\d{12}$/.test(peer.nomino_id)) {
        peer.nomino_id = await ensureIdentity(peer.id)
      }
    }
    const storedTarget = !result.data.remove && peer?.nomino_id ? peer.nomino_id : target
    const client = await db().connect()
    try {
      await client.query('begin')
      if (result.data.remove) {
        const removed = await client.query(
          'delete from web_contact_labels where owner=$1 and (target=$2 or peer=$3) returning peer',
          [owner, target, peer?.id ?? null],
        )
        const id = removed.rows[0]?.peer
        if (id)
          await client.query(
            "delete from web_relations where owner=$1 and peer=$2 and kind='contact' and not exists(select 1 from web_contact_labels where owner=$1 and peer=$2)",
            [owner, id],
          )
      } else {
        const saved = await client.query(
          'insert into web_contact_labels(owner,target,peer) values($1,$2,$3) on conflict do nothing returning peer',
          [owner, storedTarget, peer?.id ?? null],
        )
        if (saved.rows[0]?.peer && peer.id !== owner)
          await client.query("insert into web_relations values($1,$2,'contact') on conflict do nothing", [
            owner,
            peer.id,
          ])
      }
      await client.query('commit')
    } catch (e) {
      await client.query('rollback')
      throw e
    } finally {
      client.release()
    }
    return { ok: true }
  })
  app.post('/web/feedback', { preHandler: signed }, async (req, reply) => {
    const r = z
      .object({
        callId: z.uuid(),
        action: z.enum(['report', 'block']),
        note: z.string().trim().max(CALL.REPORT_MAX).optional(),
      })
      .strict()
      .safeParse(req.body)
    if (!r.success) return reply.code(400).send({ error: 'bad-request' })
    const uid = req.session!.userId
    if (await rateLimited('feedback', uid, 10, 60)) return reply.code(429).send({ error: 'rate-limited' })
    const { rows } = await db().query(
      "select caller,callee from web_calls where id=$1 and (caller=$2 or callee=$2) and state='ended'",
      [r.data.callId, uid],
    )
    if (!rows[0]) return reply.code(404).send({ error: 'not-found' })
    const peer = rows[0].caller === uid ? rows[0].callee : rows[0].caller
    if (r.data.action === 'report')
      await db().query(
        'insert into web_reports(call_id,reporter,note) values($1,$2,$3) on conflict do nothing',
        [r.data.callId, uid, r.data.note ?? ''],
      )
    else if (peer)
      await db().query("insert into web_relations values($1,$2,'block') on conflict do nothing", [uid, peer])
    return { ok: true }
  })
}
