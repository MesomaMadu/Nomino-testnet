import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify'
import { calculateJwkThumbprint, decodeProtectedHeader, importJWK } from 'jose'
import { z } from 'zod'
import { db, rateLimited } from '../db/index.ts'

const publicKey = z.object({
  kty: z.literal('RSA'), e: z.literal('AQAB'), n: z.string().regex(/^[A-Za-z0-9_-]{342}$/),
}).strict()
const upload = z.object({
  consent: z.literal(true), callId: z.uuid(), expiresIn: z.int().min(60).max(86400),
  kid: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  envelope: z.string().max(384000).regex(/^[\w-]{1,400}\.[\w-]{342}\.[\w-]{16}\.[\w-]+\.[\w-]{22}$/),
}).strict()
const header = z.object({
  alg: z.literal('RSA-OAEP-256'), enc: z.literal('A256GCM'), kid: z.string(), callId: z.uuid(),
}).strict()

// Re-evaluate authorization on every access, including after a block or contact removal.
const eligible = ` from web_calls c join users u on u.id=c.callee
  join voice_keys k on k.owner=c.callee
  join web_relations r on r.owner=c.callee and r.peer=c.caller and r.kind='contact'
  where c.id=$1 and c.state='ended' and c.reason in ('network','no_answer')
    and c.rate=0 and u.incoming_policy <> 'nobody'
    and not exists(select 1 from web_relations b where b.kind='block' and
      ((b.peer=c.caller and b.owner=c.callee) or (b.peer=c.callee and b.owner=c.caller)))`

export async function purgeNotes() {
  await db().query('delete from voice_notes where expires_at<=now()')
  await db().query("delete from android_push where updated_at<=now()-interval '30 days'")
}

export function registerVoiceNotes(app: FastifyInstance, signed: preHandlerAsyncHookHandler) {
  const opts = { preHandler: signed }
  app.put('/web/voice-key', opts, async (req, reply) => {
    const parsed = z.object({ key: publicKey.nullable() }).strict().safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: 'invalid-key' })
    const uid = req.session!.userId
    const key = parsed.data.key
    if (!key) {
      await db().query('delete from voice_keys where owner=$1', [uid])
      return { enabled: false }
    }
    try { await importJWK(key, 'RSA-OAEP-256') }
    catch { return reply.code(400).send({ error: 'invalid-key' }) }
    const kid = await calculateJwkThumbprint(key)
    await db().query(`insert into voice_keys(owner,kid,public_key) values ($1,$2,$3)
      on conflict(owner) do update set kid=excluded.kid,public_key=excluded.public_key`, [uid, kid, key])
    return { enabled: true, kid }
  })
  app.get('/web/voice-key/:id', opts, async (req, reply) => {
    const id = z.uuid().safeParse((req.params as {id:string}).id)
    if (!id.success) return reply.code(400).send({ error: 'invalid-call' })
    const { rows } = await db().query('select k.kid,k.public_key as key' + eligible +
      " and c.caller=$2 and c.ended_at>now()-interval '24 hours'", [id.data, req.session!.userId])
    return rows[0] ?? reply.code(404).send({ error: 'unavailable' })
  })
  app.put('/web/voice-note', { ...opts, bodyLimit: 400000 }, async (req, reply) => {
    const uid = req.session!.userId
    if (await rateLimited('voice-note', uid, 6, 60)) return reply.code(429).send({ error: 'rate-limited' })
    const parsed = upload.safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: 'invalid-note' })
    const { callId, kid, envelope, expiresIn } = parsed.data
    try {
      const h = header.parse(decodeProtectedHeader(envelope))
      if (h.kid !== kid || h.callId !== callId) throw Error()
    } catch { return reply.code(400).send({ error: 'invalid-envelope' }) }
    const result = await db().query(`with reserved as (
      update web_calls set voice_submitted=true where id=$1 and not voice_submitted
        and exists(select 1` + eligible +
      ` and c.caller=$2 and k.kid=$3 and c.ended_at>now()-interval '24 hours')
      returning id,callee)
      insert into voice_notes(call_id,recipient,kid,envelope,expires_at)
      select id,callee,$3,$4,now()+$5*interval '1 second' from reserved
      on conflict do nothing returning expires_at`, [callId, uid, kid, envelope, expiresIn])
    if (!result.rowCount) return reply.code(409).send({ error: 'unavailable' })
    return { status: 'queued', expiresAt: result.rows[0].expires_at }
  })
  app.get('/web/voice-note/:id', opts, async (req, reply) => {
    reply.header('Cache-Control','no-store')
    const id = z.uuid().safeParse((req.params as {id:string}).id)
    if (!id.success) return reply.code(400).send({ error: 'invalid-call' })
    const { rows } = await db().query(`select n.expires_at,n.delivered_at,
      case when n.recipient=$2 then n.envelope end as envelope
      from voice_notes n where n.call_id=$1 and n.expires_at>now() and exists(select 1` +
      eligible + ' and k.kid=n.kid and $2 in (c.caller,c.callee))', [id.data, req.session!.userId])
    if (!rows[0]) return reply.code(404).send({ error: 'unavailable' })
    return { status: rows[0].delivered_at ? 'delivered' : 'queued',
      expiresAt: rows[0].expires_at, envelope: rows[0].envelope }
  })
  app.post('/web/voice-note/action', opts, async (req, reply) => {
    const parsed = z.object({ callId: z.uuid(), action: z.enum(['received','delete']) }).strict().safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: 'invalid-action' })
    const { action, callId } = parsed.data
    const { rowCount } = await db().query(action === 'delete'
      ? `delete from voice_notes n using web_calls c where n.call_id=$1 and c.id=n.call_id
          and $2 in (c.caller,c.callee)`
      : `update voice_notes n set delivered_at=coalesce(delivered_at,now()) where call_id=$1
          and recipient=$2 and expires_at>now() and exists(select 1` + eligible + ' and k.kid=n.kid)',
      [callId, req.session!.userId])
    if (!rowCount) return reply.code(404).send({ error: 'unavailable' })
    return { status: action === 'delete' ? 'deleted' : 'delivered' }
  })
}
