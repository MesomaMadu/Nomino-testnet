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
 * Enables real encrypted peer-to-peer WebRTC voice calling on Vercel Functions without a persistent WS server.
 */

interface CallMeta {
  answerDevice: string | null
  ready: string[]
  deadline: number
  from: string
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
  z.object({ t: z.enum(['rtc:offer', 'rtc:answer']), callId: z.uuid(), sdp: z.string().max(12000) }).strict(),
  z
    .object({
      t: z.literal('rtc:ice'),
      callId: z.uuid(),
      candidate: z
        .object({
          candidate: z.string().max(2048),
          sdpMid: z.string().nullable().optional(),
          sdpMLineIndex: z.number().int().nullable().optional(),
          usernameFragment: z.string().nullable().optional(),
        })
        .strict(),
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

async function getMeta(callId: string, fallback: CallMeta): Promise<CallMeta> {
  const raw = await kv().get(metaKey(callId))
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as CallMeta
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
            coalesce('@'||u.handle, u.nomino_id) as from_label
     from web_calls c join users u on u.id = c.caller
     where c.id = $1`,
    [callId],
  )
  return rows[0] ?? null
}

async function advanceCall(row: CallRow, meta: CallMeta, actor: Role, event: Event, senderUid?: string) {
  const next = transition(row.state, actor, event)
  if (!next) return { ok: false as const, selfPacket: null as object | null }
  const { rows } = await db().query<{ active_at: string | null }>(
    `update web_calls
     set state = $2,
         reason = $3,
         active_at = case when $2 = 'active' then coalesce(active_at, now()) else active_at end,
         ended_at = case when $2 = 'ended' then now() else ended_at end
     where id = $1
     returning active_at`,
    [row.id, next.state, next.reason ?? null],
  )
  row.state = next.state
  row.reason = next.reason ?? null
  row.active_at = rows[0]?.active_at ?? row.active_at
  if (row.state === 'connecting') {
    meta.deadline = Date.now() + config.connectTimeoutMs
  }
  await setMeta(row.id, meta)

  const callerPacket = buildStatePacket(row, meta, row.caller, next.reason)
  const calleePacket = row.callee ? buildStatePacket(row, meta, row.callee, next.reason) : null

  if (senderUid !== row.caller) {
    await pushSignal(row.caller, row.caller_device, callerPacket)
  }
  if (row.callee && calleePacket && senderUid !== row.callee) {
    await pushSignal(row.callee, meta.answerDevice, calleePacket)
  }

  const selfPacket = senderUid === row.caller ? callerPacket : senderUid === row.callee ? calleePacket : null
  if (row.state === 'ended') {
    await kv().del(metaKey(row.id))
  }
  return { ok: true as const, selfPacket }
}

async function sweepUserCalls(uid: string) {
  const { rows } = await db().query<CallRow>(
    `select c.id, c.caller, c.callee, c.target, c.rate::text as rate, c.default_rate, c.state,
            c.caller_device, c.created_at, c.active_at, c.reason,
            coalesce('@'||u.handle, u.nomino_id) as from_label
     from web_calls c join users u on u.id = c.caller
     where (c.caller = $1 or c.callee = $1) and c.state in ('calling', 'ringing', 'connecting')`,
    [uid],
  )
  const now = Date.now()
  for (const row of rows) {
    const created = new Date(row.created_at).getTime()
    const meta = await getMeta(row.id, {
      answerDevice: null,
      ready: [],
      deadline: created + CALL.RING_TIMEOUT_MS,
      from: row.from_label,
    })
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

    await sweepUserCalls(uid)

    // Periodic lightweight cleanup of stale delivered signals older than 2 minutes.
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

    // On initial poll (after=0), also surface any active incoming call waiting to be answered.
    if (after === 0 && packets.length === 0) {
      const active = await db().query<CallRow>(
        `select c.id, c.caller, c.callee, c.target, c.rate::text as rate, c.default_rate, c.state,
                c.caller_device, c.created_at, c.active_at, c.reason,
                coalesce('@'||u.handle, u.nomino_id) as from_label
         from web_calls c join users u on u.id = c.caller
         where c.callee = $1 and c.state in ('calling', 'ringing')
         order by c.created_at desc
         limit 1`,
        [uid],
      )
      const incoming = active.rows[0]
      if (incoming) {
        const meta = await getMeta(incoming.id, {
          answerDevice: null,
          ready: [],
          deadline: new Date(incoming.created_at).getTime() + CALL.RING_TIMEOUT_MS,
          from: incoming.from_label,
        })
        packets.push(buildStatePacket(incoming, meta, uid))
      }
      // Advance cursor past older stale signals so they don't replay.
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

    if (m.t === 'call:invite') {
      const target = dialTarget(m.to)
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

      const me = (await db().query('select nomino_id, handle, rate_confirmed from users where id = $1', [uid])).rows[0]
      if (!me?.rate_confirmed) return { packets: [{ t: 'error', code: 'confirm-rate', callId: m.callId }] }

      const peer = await resolveTarget(target)
      const relations = await db().query('select kind from web_relations where owner = $1 and peer = $2', [
        peer?.id ?? null,
        uid,
      ])
      const blocked = relations.rows.some((r) => r.kind === 'block')
      const free = relations.rows.some((r) => r.kind === 'contact')
      let callee = peer?.rate_confirmed && !blocked && peer.id !== uid ? (peer.id as string) : null
      if (callee) {
        const limits = config.rateLimits
        const pairLimited = await rateLimited('web-ring-pair', `${uid}/${callee}`, limits.ringsPerPair, limits.windowSeconds)
        if (pairLimited || (await rateLimited('web-ring-callee', callee, limits.ringsPerCallee, limits.windowSeconds))) {
          callee = null
        }
      }

      const rate = free ? '0' : publicRate(peer ?? { rate_per_second: null })
      const defaultRate = !free && peer?.rate_per_second == null
      const fromLabel = me.handle ? '@' + me.handle : (me.nomino_id as string)
      const inserted = await db().query(
        "insert into web_calls(id, caller, callee, target, rate, state, caller_device, default_rate) values($1,$2,$3,$4,$5,'calling',$6,$7) on conflict do nothing",
        [m.callId, uid, callee, target, rate, device, defaultRate],
      )
      if (!inserted.rowCount) return { packets: [{ t: 'error', code: 'invalid-call', callId: m.callId }] }

      const meta: CallMeta = {
        answerDevice: null,
        ready: [],
        deadline: Date.now() + CALL.RING_TIMEOUT_MS,
        from: fromLabel,
      }
      await setMeta(m.callId, meta)

      const row = await loadCall(m.callId)
      if (!row) return { packets: [{ t: 'error', code: 'invalid-call', callId: m.callId }] }

      // Check if callee is already busy in another live call
      if (callee) {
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
      }

      packets.push(buildStatePacket(row, meta, uid))
      return { packets }
    }

    const row = await loadCall(m.callId)
    if (!row || row.state === 'ended') {
      return { packets: [{ t: 'error', code: 'call-ended', callId: m.callId }] }
    }

    const created = new Date(row.created_at).getTime()
    const meta = await getMeta(row.id, {
      answerDevice: null,
      ready: [],
      deadline: created + CALL.RING_TIMEOUT_MS,
      from: row.from_label,
    })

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
      if (peerUid) await pushSignal(peerUid, peerDevice, m)
      return { packets }
    }

    if (m.t === 'media:ready') {
      if (row.state === 'connecting') {
        if (!meta.ready.includes(uid)) meta.ready.push(uid)
        await setMeta(row.id, meta)
        if (meta.ready.length >= 2) {
          const res = await advanceCall(row, meta, 'server', 'verified', uid)
          if (res.selfPacket) packets.push(res.selfPacket)
        }
      }
      return { packets }
    }

    const event = (m.t === 'call:end' ? m.reason : m.t.slice(5)) as Event
    if (m.t === 'call:answer' && isCallee && (row.state === 'calling' || row.state === 'ringing')) {
      meta.answerDevice = device
      await setMeta(row.id, meta)
    }

    const res = await advanceCall(row, meta, actor, event, uid)
    if (!res.ok) {
      if (m.t === 'call:delivered' && isCallee && row.state === 'ringing') return { packets }
      return { packets: [{ t: 'error', code: 'invalid-state', callId: row.id }] }
    }
    if (res.selfPacket) packets.push(res.selfPacket)
    return { packets }
  })
}
