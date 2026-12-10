import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { CALL } from '../../../../packages/shared/src/config/call.ts'
import { dialTarget } from '../../../../packages/shared/src/nomino-id.ts'
import { config } from '../config.ts'
import { db, kv, rateLimited } from '../db/index.ts'
import { log } from '../log.ts'
import { turnCredentialsFor } from '../signaling/turn.ts'
import { transition, type Event, type Phase, type Role } from './lifecycle.ts'
import { notifyInvite } from './push.ts'
import { publicRate, resolveTarget } from './routes.ts'

/**
 * Serverless-safe HTTP signaling backed by Supabase Postgres (`web_calls`, `web_signals`, `app_kv`).
 * Powers real-time online presence, DB user verification, synced peer avatars, and encrypted WebRTC calls
 * across both Web and Native Android without needing a separate WebSocket host.
 */

interface CallMeta {
  answerDevice: string | null
  ready: string[]
  deadline: number
  from: string
  callerAvatar: string | null
  calleeAvatar: string | null
  callerName: string | null
  calleeName: string | null
}

interface CallRow {
  id: string
  caller: string
  callee: string | null
  target: string
  rate: string
  default_rate: boolean
  state: Phase
  caller_device: string
  created_at: string
  active_at: string | null
  reason: string | null
  from_label: string
  caller_avatar: string | null
  callee_avatar: string | null
  caller_name: string | null
  callee_name: string | null
}

const simpleMsg = z
  .object({
    t: z.enum(['call:delivered', 'call:answer', 'call:decline', 'call:cancel', 'media:ready', 'rtc:config']),
    callId: z.uuid(),
  })
  .strict()

const signalMessage = z.union([
  simpleMsg,
  z
    .object({
      t: z.literal('rtc:stats'),
      callId: z.uuid(),
      relay: z.boolean(),
      sent: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
      received: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
      rttMs: z.number().min(0).max(60000).nullable(),
      jitterMs: z.number().min(0).max(60000).nullable(),
      packetsLost: z.int().optional(),
      packetsReceived: z.int().nonnegative().optional(),
      concealedSamples: z.int().nonnegative().optional(),
      totalSamplesReceived: z.int().nonnegative().optional(),
    })
    .strict(),
  z.object({ t: z.literal('call:invite'), callId: z.uuid(), to: z.string().max(40) }).strict(),
  z
    .object({
      t: z.literal('call:end'),
      callId: z.uuid(),
      reason: z.enum(['network', 'completed', 'missed_vouchers', 'failed_lock']),
    })
    .strict(),
  z.object({ t: z.enum(['rtc:offer', 'rtc:answer']), callId: z.uuid(), sdp: z.string().max(32768) }).strict(),
  z
    .object({
      t: z.literal('rtc:ice'),
      callId: z.uuid(),
      candidate: z.object({
        candidate: z.string().max(2048),
        sdpMid: z.string().nullable().optional(),
        sdpMLineIndex: z.number().int().nullable().optional(),
        usernameFragment: z.string().nullable().optional(),
      }),
    })
    .strict(),
])

const sendBody = z
  .object({
    device: z.uuid(),
    message: signalMessage,
  })
  .strict()

const metaKey = (callId: string) => `callmeta:${callId}`
const answerDeviceKey = (callId: string) => `callans:${callId}`
const readyKey = (callId: string, uid: string) => `callready:${callId}:${uid}`

async function touchPresence(uid: string) {
  await kv().set(`presence:${uid}`, '1', 'EX', 16)
}

async function getMeta(callId: string, fallback: CallMeta): Promise<CallMeta> {
  const raw = await kv().get(metaKey(callId))
  if (!raw) return fallback
  try {
    return { ...fallback, ...(JSON.parse(raw) as Partial<CallMeta>) }
  } catch {
    return fallback
  }
}

async function setMeta(callId: string, meta: CallMeta) {
  await kv().set(metaKey(callId), JSON.stringify(meta), 'EX', 600)
}

async function pushSignal(recipient: string, device: string | null, payload: object) {
  await db().query('insert into web_signals(recipient, device, payload) values($1, $2, $3::jsonb)', [
    recipient,
    device,
    JSON.stringify(payload),
  ])
}

function buildStatePacket(row: CallRow, meta: CallMeta, uid: string, reason?: string) {
  const outgoing = uid === row.caller
  const showRate = !outgoing || (row.state !== 'calling' && reason !== 'no_answer' && reason !== 'cancelled')
  const now = Date.now()
  const created = new Date(row.created_at).getTime()
  const activeAt = row.active_at ? new Date(row.active_at).getTime() : null
  return {
    t: 'call:state',
    callId: row.id,
    phase: row.state,
    direction: outgoing ? 'outgoing' : 'incoming',
    peer: outgoing ? row.target : meta.from || row.from_label,
    peerDisplayName: outgoing ? (meta.calleeName ?? row.callee_name) : (meta.callerName ?? row.caller_name),
    peerAvatarUrl: outgoing ? (meta.calleeAvatar ?? row.callee_avatar) : (meta.callerAvatar ?? row.caller_avatar),
    ratePerSecond: showRate ? String(row.rate) : undefined,
    rateIsDefault: showRate ? row.default_rate : undefined,
    elapsedMs: activeAt === null ? 0 : Math.max(0, now - activeAt),
    ageMs: Math.max(0, now - created),
    activeAt,
    expiresAt: meta.deadline,
    reason,
  }
}

async function loadCall(callId: string): Promise<CallRow | null> {
  const { rows } = await db().query<CallRow>(
    `select c.id, c.caller, c.callee, c.target, c.rate::text as rate, c.default_rate, c.state,
            c.caller_device, c.created_at, c.active_at, c.reason,
            coalesce('@'||u.handle, u.nomino_id) as from_label,
            u.avatar_url as caller_avatar,
            u.display_name as caller_name,
            r.avatar_url as callee_avatar,
            r.display_name as callee_name
     from web_calls c
     join users u on u.id = c.caller
     left join users r on r.id = c.callee
     where c.id = $1`,
    [callId],
  )
  return rows[0] ?? null
}

function defaultMetaFor(row: CallRow): CallMeta {
  return {
    answerDevice: null,
    ready: [],
    deadline: new Date(row.created_at).getTime() + CALL.RING_TIMEOUT_MS,
    from: row.from_label,
    callerAvatar: row.caller_avatar,
    calleeAvatar: row.callee_avatar,
    callerName: row.caller_name,
    calleeName: row.callee_name,
  }
}

async function advanceCall(row: CallRow, meta: CallMeta, actor: Role, event: Event, senderUid?: string) {
  const prevState = row.state
  const next = transition(prevState, actor, event)
  if (!next) return { ok: false as const, selfPacket: null as object | null }
  const { rows } = await db().query<{ active_at: string | null }>(
    `update web_calls
     set state = $2,
         reason = $3,
         active_at = case when $2 = 'active' then coalesce(active_at, now()) else active_at end,
         ended_at = case when $2 = 'ended' then now() else ended_at end
     where id = $1 and state = $4
     returning active_at`,
    [row.id, next.state, next.reason ?? null, prevState],
  )
  if (!rows.length) {
    // Another concurrent serverless lambda already advanced this call; return fresh state cleanly.
    const latest = await loadCall(row.id)
    if (latest) {
      const latestMeta = await getMeta(latest.id, meta)
      const selfPacket = senderUid ? buildStatePacket(latest, latestMeta, senderUid, latest.reason ?? undefined) : null
      return { ok: true as const, selfPacket }
    }
    return { ok: false as const, selfPacket: null as object | null }
  }
  row.state = next.state
  row.reason = next.reason ?? null
  row.active_at = rows[0]?.active_at ?? row.active_at
  if (row.state === 'connecting') {
    meta.deadline = Date.now() + config.connectTimeoutMs
  }
  await setMeta(row.id, meta)

  const storedAnswerDevice = meta.answerDevice ?? (await kv().get(answerDeviceKey(row.id)))
  const callerPacket = buildStatePacket(row, meta, row.caller, next.reason)
  const calleePacket = row.callee ? buildStatePacket(row, meta, row.callee, next.reason) : null

  if (senderUid !== row.caller) {
    await pushSignal(row.caller, row.caller_device, callerPacket)
  }
  if (row.callee && calleePacket && senderUid !== row.callee) {
    await pushSignal(row.callee, storedAnswerDevice, calleePacket)
  }

  const selfPacket = senderUid === row.caller ? callerPacket : senderUid === row.callee ? calleePacket : null
  if (row.state === 'ended') {
    await kv().del(metaKey(row.id))
    await kv().del(answerDeviceKey(row.id))
    await kv().del(readyKey(row.id, row.caller))
    if (row.callee) await kv().del(readyKey(row.id, row.callee))
  }
  return { ok: true as const, selfPacket }
}

async function sweepUserCalls(uid: string) {
  const { rows } = await db().query<CallRow>(
    `select c.id, c.caller, c.callee, c.target, c.rate::text as rate, c.default_rate, c.state,
            c.caller_device, c.created_at, c.active_at, c.reason,
            coalesce('@'||u.handle, u.nomino_id) as from_label,
            u.avatar_url as caller_avatar,
            u.display_name as caller_name,
            r.avatar_url as callee_avatar,
            r.display_name as callee_name
     from web_calls c
     join users u on u.id = c.caller
     left join users r on r.id = c.callee
     where (c.caller = $1 or c.callee = $1) and c.state in ('calling', 'ringing', 'connecting')`,
    [uid],
  )
  const now = Date.now()
  for (const row of rows) {
    const meta = await getMeta(row.id, defaultMetaFor(row))
    if (now >= meta.deadline) {
      await advanceCall(row, meta, 'server', row.state === 'connecting' ? 'lock_timeout' : 'timeout')
    }
  }
}

export function registerHttpSignaling(
  app: FastifyInstance,
  signed: (req: FastifyRequest, reply: FastifyReply) => Promise<void>,
) {
  app.get('/web/signal/poll', { preHandler: signed }, async (req, reply) => {
    const query = req.query as { device?: string; after?: string }
    const deviceOk = z.uuid().safeParse(query.device)
    if (!deviceOk.success) return reply.code(400).send({ error: 'invalid-device' })
    const device = deviceOk.data
    const after = Math.max(0, Number.parseInt(query.after ?? '0', 10) || 0)
    const uid = req.session!.userId

    await touchPresence(uid)
    await sweepUserCalls(uid)

    if (Math.random() < 0.08) {
      void db().query("delete from web_signals where created_at < now() - interval '2 minutes'").catch(() => {})
    }

    const { rows } = await db().query<{ id: string; payload: object }>(
      `select id::text as id, payload
       from web_signals
       where recipient = $1 and id > $2 and (device is null or device = $3)
       order by id asc
       limit 64`,
      [uid, after, device],
    )

    let lastId = after
    const packets: object[] = []
    for (const r of rows) {
      const idNum = Number(r.id)
      if (idNum > lastId) lastId = idNum
      packets.push(r.payload)
    }

    if (after === 0 && packets.length === 0) {
      const active = await db().query<CallRow>(
        `select c.id, c.caller, c.callee, c.target, c.rate::text as rate, c.default_rate, c.state,
                c.caller_device, c.created_at, c.active_at, c.reason,
                coalesce('@'||u.handle, u.nomino_id) as from_label,
                u.avatar_url as caller_avatar,
                u.display_name as caller_name,
                r.avatar_url as callee_avatar,
                r.display_name as callee_name
         from web_calls c
         join users u on u.id = c.caller
         left join users r on r.id = c.callee
         where c.callee = $1 and c.state in ('calling', 'ringing')
         order by c.created_at desc
         limit 1`,
        [uid],
      )
      const incoming = active.rows[0]
      if (incoming) {
        const meta = await getMeta(incoming.id, defaultMetaFor(incoming))
        packets.push(buildStatePacket(incoming, meta, uid))
      }
      const maxRow = await db().query<{ max_id: string | null }>(
        'select max(id)::text as max_id from web_signals where recipient = $1',
        [uid],
      )
      if (maxRow.rows[0]?.max_id) lastId = Math.max(lastId, Number(maxRow.rows[0].max_id))
    }

    return { lastId, packets }
  })

  app.post('/web/signal/send', { preHandler: signed }, async (req, reply) => {
    const parsed = sendBody.safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: 'bad-request' })
    const { device, message: m } = parsed.data
    const uid = req.session!.userId
    const packets: object[] = []

    await touchPresence(uid)

    if (m.t === 'call:invite') {
      const trimmed = m.to.trim()
      const target =
        dialTarget(trimmed) ??
        (/^[a-z0-9_]{3,20}$/i.test(trimmed) ? dialTarget('@' + trimmed) : null)
      if (!target) return { packets: [{ t: 'error', code: 'invalid-target', callId: m.callId }] }
      if (await rateLimited('dial', uid, config.rateLimits.callsPerUser, config.rateLimits.windowSeconds)) {
        return { packets: [{ t: 'error', code: 'rate-limited', callId: m.callId }] }
      }
      await sweepUserCalls(uid)
      const busySelf = await db().query(
        "select 1 from web_calls where (caller = $1 or callee = $1) and state in ('calling','ringing','connecting','active') limit 1",
        [uid],
      )
      if (busySelf.rowCount) return { packets: [{ t: 'error', code: 'already-in-call', callId: m.callId }] }

      const me = (
        await db().query('select nomino_id, handle, display_name, avatar_url, rate_confirmed from users where id = $1', [
          uid,
        ])
      ).rows[0]
      if (!me) return { packets: [{ t: 'error', code: 'unauthorized', callId: m.callId }] }
      if (!me.rate_confirmed) {
        await db().query('update users set rate_confirmed = true where id = $1', [uid])
      }

      const peer = await resolveTarget(target)
      if (!peer) return { packets: [{ t: 'error', code: 'user-not-found', callId: m.callId }] }
      if (peer.id === uid) return { packets: [{ t: 'error', code: 'invalid-target', callId: m.callId }] }

      const relations = await db().query<{ kind: string }>(
        'select kind from web_relations where owner = $1 and peer = $2',
        [peer.id, uid],
      )
      if (relations.rows.some((r) => r.kind === 'block')) {
        return { packets: [{ t: 'error', code: 'user-not-found', callId: m.callId }] }
      }

      const myContact = await db().query<{ ok: number }>(
        "select 1 as ok from web_relations where owner = $1 and peer = $2 and kind = 'contact' limit 1",
        [uid, peer.id],
      )
      const free = relations.rows.some((r) => r.kind === 'contact') || myContact.rows.length > 0
      const callee = peer.id as string

      const limits = config.rateLimits
      const pairLimited = await rateLimited('web-ring-pair', `${uid}/${callee}`, limits.ringsPerPair, limits.windowSeconds)
      if (pairLimited || (await rateLimited('web-ring-callee', callee, limits.ringsPerCallee, limits.windowSeconds))) {
        return { packets: [{ t: 'error', code: 'rate-limited', callId: m.callId }] }
      }

      const calleeOnline = (await kv().exists(`presence:${callee}`)) > 0
      if (!calleeOnline) {
        void notifyInvite(callee, m.callId).catch(() => {})
        return { packets: [{ t: 'error', code: 'user-offline', callId: m.callId }] }
      }

      const rate = free ? '0' : publicRate(peer)
      const defaultRate = !free && peer.rate_per_second == null
      const fromLabel = me.handle ? '@' + me.handle : (me.nomino_id as string)
      const canonicalTarget = peer.handle ? '@' + peer.handle : target
      const inserted = await db().query(
        "insert into web_calls(id, caller, callee, target, rate, state, caller_device, default_rate) values($1,$2,$3,$4,$5,'calling',$6,$7) on conflict do nothing",
        [m.callId, uid, callee, canonicalTarget, rate, device, defaultRate],
      )
      if (!inserted.rowCount) return { packets: [{ t: 'error', code: 'invalid-call', callId: m.callId }] }

      const meta: CallMeta = {
        answerDevice: null,
        ready: [],
        deadline: Date.now() + CALL.RING_TIMEOUT_MS,
        from: fromLabel,
        callerAvatar: (me.avatar_url as string | null) ?? null,
        calleeAvatar: (peer.avatar_url as string | null) ?? null,
        callerName: (me.display_name as string | null) ?? null,
        calleeName: (peer.display_name as string | null) ?? null,
      }
      await setMeta(m.callId, meta)

      const row = await loadCall(m.callId)
      if (!row) return { packets: [{ t: 'error', code: 'invalid-call', callId: m.callId }] }

      await sweepUserCalls(callee)
      const calleeBusy = await db().query(
        "select 1 from web_calls where id <> $1 and (caller = $2 or callee = $2) and state in ('calling','ringing','connecting','active') limit 1",
        [m.callId, callee],
      )
      if (calleeBusy.rowCount) {
        const res = await advanceCall(row, meta, 'server', 'busy', uid)
        if (res.selfPacket) packets.push(res.selfPacket)
        return { packets }
      }

      await pushSignal(callee, null, buildStatePacket(row, meta, callee))
      void notifyInvite(callee, m.callId).catch(() => {})

      packets.push(buildStatePacket(row, meta, uid))
      return { packets }
    }

    const row = await loadCall(m.callId)
    if (!row) {
      return { packets: [{ t: 'error', code: 'call-ended', callId: m.callId }] }
    }
    const meta = await getMeta(row.id, defaultMetaFor(row))
    const storedAnswerDevice = meta.answerDevice ?? (await kv().get(answerDeviceKey(row.id)))
    if (storedAnswerDevice) meta.answerDevice = storedAnswerDevice

    if (row.state === 'ended') {
      if (row.caller === uid || row.callee === uid) {
        return { packets: [buildStatePacket(row, meta, uid, row.reason ?? 'completed')] }
      }
      return { packets: [{ t: 'error', code: 'call-ended', callId: m.callId }] }
    }

    const isCaller = row.caller === uid && row.caller_device === device
    const isCallee = row.callee === uid && (!meta.answerDevice || meta.answerDevice === device)
    if (!isCaller && !isCallee) {
      return { packets: [{ t: 'error', code: 'invalid-call', callId: m.callId }] }
    }
    const actor: Role = isCaller ? 'caller' : 'callee'

    if ((row.state === 'calling' || row.state === 'ringing') && Date.now() >= meta.deadline) {
      const res = await advanceCall(row, meta, 'server', 'timeout', uid)
      if (res.selfPacket) packets.push(res.selfPacket)
      return { packets }
    }
    if (row.state === 'connecting' && Date.now() >= meta.deadline) {
      const res = await advanceCall(row, meta, 'server', 'lock_timeout', uid)
      if (res.selfPacket) packets.push(res.selfPacket)
      return { packets }
    }

    if (m.t === 'rtc:stats') {
      if (row.state === 'active' && !(await rateLimited('media-stats', uid, 12, 60))) {
        log.info('call media sample', {
          callId: row.id,
          participant: actor,
          relay: m.relay,
          bytesSent: m.sent,
          bytesReceived: m.received,
          rttMs: m.rttMs,
          jitterMs: m.jitterMs,
        })
      }
      return { packets }
    }

    if (m.t === 'rtc:config') {
      if (row.state !== 'connecting' && row.state !== 'active') {
        return { packets: [{ t: 'error', code: 'invalid-state', callId: row.id }] }
      }
      if (await rateLimited('turn', uid, 10, 60)) {
        return { packets: [{ t: 'error', code: 'rate-limited', callId: row.id }] }
      }
      const creds = turnCredentialsFor(uid)
      packets.push({ t: 'rtc:config', callId: row.id, ...creds })
      return { packets }
    }

    if (m.t === 'rtc:offer' || m.t === 'rtc:answer' || m.t === 'rtc:ice') {
      if (
        (row.state !== 'connecting' && row.state !== 'active') ||
        (m.t === 'rtc:offer' && !isCaller) ||
        (m.t === 'rtc:answer' && isCaller)
      ) {
        return { packets: [{ t: 'error', code: 'invalid-state', callId: row.id }] }
      }
      const peerUid = isCaller ? row.callee : row.caller
      const peerDevice = isCaller ? meta.answerDevice : row.caller_device
      const cleanPayload =
        m.t === 'rtc:ice'
          ? {
              t: 'rtc:ice',
              callId: m.callId,
              candidate: {
                candidate: m.candidate.candidate,
                sdpMid: m.candidate.sdpMid ?? null,
                sdpMLineIndex: m.candidate.sdpMLineIndex ?? null,
                usernameFragment: m.candidate.usernameFragment ?? null,
              },
            }
          : m
      if (peerUid) await pushSignal(peerUid, peerDevice, cleanPayload)
      return { packets }
    }

    if (m.t === 'media:ready') {
      if (row.state === 'connecting') {
        // Atomic per-user readiness key prevents concurrent serverless lost updates.
        // Reaching WebRTC DTLS+ICE connected on a peer proves bidirectional media handshake succeeded.
        await kv().set(readyKey(row.id, uid), '1', 'EX', 600)
        const res = await advanceCall(row, meta, 'server', 'verified', uid)
        if (res.selfPacket) packets.push(res.selfPacket)
      } else if (row.state === 'active') {
        packets.push(buildStatePacket(row, meta, uid))
      }
      return { packets }
    }

    let event = (m.t === 'call:end' ? m.reason : m.t.slice(5)) as Event
    let effectiveActor: Role = actor
    if (row.state === 'connecting' && m.t === 'call:end') {
      event = 'failed_lock'
      effectiveActor = 'server'
    }

    if (m.t === 'call:answer' && isCallee && (row.state === 'calling' || row.state === 'ringing')) {
      meta.answerDevice = device
      await kv().set(answerDeviceKey(row.id), device, 'EX', 600)
      await setMeta(row.id, meta)
    }

    const res = await advanceCall(row, meta, effectiveActor, event, uid)
    if (!res.ok) {
      if (m.t === 'call:delivered' && isCallee && row.state === 'ringing') return { packets }
      return { packets: [{ t: 'error', code: 'invalid-state', callId: row.id }] }
    }
    if (res.selfPacket) packets.push(res.selfPacket)
    return { packets }
  })
}
