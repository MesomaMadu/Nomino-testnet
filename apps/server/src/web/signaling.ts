import type { ServerWebSocket } from 'bun'
import { z } from 'zod'
import { CALL } from '../../../../packages/shared/src/config/call.ts'
import { dialTarget } from '../../../../packages/shared/src/nomino-id.ts'
import { db, rateLimited } from '../db/index.ts'
import { config } from '../config.ts'
import { log } from '../log.ts'
import { publicRate, resolveTarget } from './routes.ts'
import { transition, type Event, type Phase, type Role } from './lifecycle.ts'
import { notifyInvite } from './push.ts'
import { turnCredentialsFor } from '../signaling/turn.ts'

export interface Peer {
  uid: string
  sid: string
  device: string
  lastSeen: number
  count: number
  window: number
}
type Socket = ServerWebSocket<Peer>
type Leg = {
  id: string
  caller: string
  callee: string | null
  from: string
  target: string
  device: string
  answerDevice: string | null
  rate: string
  defaultRate: boolean
  state: Phase
  created: number
  activeAt: number | null
  deadline: number
  pushSent: boolean
  ready: Set<string>
}
const sockets = new Set<Socket>()
const calls = new Map<string, Leg>()
const parties = new Map<string, string>()
// One writer orders all invite, device, and timer events. A DB failure never poisons the queue.
let work = Promise.resolve()
let pendingMessages = 0
const pendingPerSocket = new WeakMap<Socket, number>()
export function queueMessage(ws: Socket, raw: string) {
  const queued = pendingPerSocket.get(ws) ?? 0
  if (pendingMessages >= config.maxPendingSignalMessages || queued >= config.maxPendingPerSocket) {
    ws.close(1013)
    return
  }
  pendingMessages++
  pendingPerSocket.set(ws, queued + 1)
  void enqueue(async () => {
    try {
      await receive(ws, raw)
    } finally {
      pendingMessages--
      pendingPerSocket.set(ws, (pendingPerSocket.get(ws) ?? 1) - 1)
    }
  })
}
export function enqueue(fn: () => Promise<void>) {
  work = work.then(fn).catch(() => log.error('web signaling operation failed', {}))
  return work
}
function devices(uid: string | null) {
  return [...sockets].filter((s) => s.data.uid === uid && Date.now() - s.data.lastSeen < CALL.PRESENCE_TTL_MS)
}
function emit(ws: Socket, msg: object) {
  if (ws.getBufferedAmount() > config.maxBufferedBytes) ws.close(1009)
  else ws.send(JSON.stringify(msg))
}
function participants(c: Leg) {
  return [
    ...devices(c.caller).filter((s) => s.data.device === c.device),
    ...devices(c.callee).filter((s) => !c.answerDevice || s.data.device === c.answerDevice),
  ]
}
function view(c: Leg, ws: Socket, reason?: string) {
  const outgoing = ws.data.uid === c.caller
  const showRate = !outgoing || (c.state !== 'calling' && reason !== 'no_answer' && reason !== 'cancelled')
  const now = Date.now()
  return {
    t: 'call:state',
    callId: c.id,
    phase: c.state,
    direction: outgoing ? 'outgoing' : 'incoming',
    peer: outgoing ? c.target : c.from,
    ratePerSecond: showRate ? c.rate : undefined,
    rateIsDefault: showRate ? c.defaultRate : undefined,
    elapsedMs: c.activeAt === null ? 0 : Math.max(0, now - c.activeAt),
    ageMs: Math.max(0, now - c.created),
    activeAt: c.activeAt,
    expiresAt: c.deadline,
    reason,
  }
}

async function advance(c: Leg, actor: Role, event: Event) {
  const next = transition(c.state, actor, event)
  if (!next) return false
  await db().query(
    "update web_calls set state=$2,reason=$3,active_at=case when $2='active' then now() else active_at end,ended_at=case when $2='ended' then now() else ended_at end where id=$1",
    [c.id, next.state, next.reason ?? null],
  )
  c.state = next.state
  if (c.state === 'connecting') c.deadline = Date.now() + (c.rate === '0' ? config.connectTimeoutMs : CALL.LOCK_TIMEOUT_MS)
  if (c.state === 'active') c.activeAt = Date.now()
  log.info('web call transition', { callId: c.id, state: c.state, event, actor, rate: c.rate, reason: next.reason, ready: c.ready.size })
  for (const s of participants(c)) emit(s, view(c, s, next.reason))
  if (c.state === 'ended') {
    calls.delete(c.id)
    for (const uid of [c.caller, c.callee]) if (uid && parties.get(uid) === c.id) parties.delete(uid)
  }
  return true
}

const simple = z
  .object({
    t: z.enum(['call:delivered', 'call:answer', 'call:decline', 'call:cancel', 'media:ready', 'rtc:config']),
    callId: z.uuid(),
  })
  .strict()
const message = z.union([
  simple,
  z.object({
    t: z.literal('rtc:stats'), callId: z.uuid(), relay: z.boolean(),
    sent: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    received: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    rttMs: z.number().min(0).max(60000).nullable(), jitterMs: z.number().min(0).max(60000).nullable(),
    // RTP loss may be negative when duplicate packets arrive.
    packetsLost: z.int().optional(),
    packetsReceived: z.int().nonnegative().optional(),
    concealedSamples: z.int().nonnegative().optional(),
    totalSamplesReceived: z.int().nonnegative().optional(),
  }).strict(),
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
function error(ws: Socket, code: string, callId?: string) {
  emit(ws, { t: 'error', code, callId })
}

async function invite(ws: Socket, id: string, raw: string) {
  const uid = ws.data.uid,
    target = dialTarget(raw)
  if (!target) return error(ws, 'invalid-target', id)
  if (await rateLimited('dial', uid, config.rateLimits.callsPerUser, config.rateLimits.windowSeconds))
    return error(ws, 'rate-limited', id)
  if (parties.has(uid)) return error(ws, 'already-in-call', id)
  const me = (await db().query('select nomino_id,handle,rate_confirmed from users where id=$1', [uid]))
    .rows[0]
  if (!me?.rate_confirmed) return error(ws, 'confirm-rate', id)
  const peer = await resolveTarget(target)
  const relations = await db().query('select kind from web_relations where owner=$1 and peer=$2', [
    peer?.id ?? null,
    uid,
  ])
  const blocked = relations.rows.some((r) => r.kind === 'block')
  const free = relations.rows.some((r) => r.kind === 'contact')
  let callee = peer?.rate_confirmed && !blocked && peer.id !== uid ? (peer.id as string) : null
  if (callee) {
    const limits = config.rateLimits
    const pairLimited = await rateLimited('web-ring-pair', uid + '/' + callee, limits.ringsPerPair, limits.windowSeconds)
    if (pairLimited || await rateLimited('web-ring-callee', callee, limits.ringsPerCallee, limits.windowSeconds))
      callee = null // Use the ordinary unreachable timeline without disclosing the recipient's status.
  }
  const now = Date.now()
  const c: Leg = {
    id,
    caller: uid,
    callee,
    device: ws.data.device,
    answerDevice: null,
    target,
    from: me.handle ? '@' + me.handle : me.nomino_id,
    rate: free ? '0' : publicRate(peer ?? { rate_per_second: null }),
    defaultRate: !free && peer?.rate_per_second == null,
    state: 'calling',
    created: now,
    deadline: now + CALL.RING_TIMEOUT_MS,
    activeAt: null,
    pushSent: false,
    ready: new Set(),
  }
  const inserted = await db().query(
    "insert into web_calls(id,caller,callee,target,rate,state,caller_device,default_rate) values($1,$2,$3,$4,$5,'calling',$6,$7) on conflict do nothing",
    [id, uid, callee, target, c.rate, c.device, c.defaultRate],
  )
  if (!inserted.rowCount) return error(ws, 'invalid-call', id)
  calls.set(id, c)
  parties.set(uid, id)
  emit(ws, view(c, ws))
  if (!callee) return
  if (devices(callee).length && parties.has(callee)) {
    await advance(c, 'server', 'busy')
    return
  }
  if (!parties.has(callee)) parties.set(callee, id)
  for (const s of devices(callee)) emit(s, view(c, s))
  if (!devices(callee).length) {
    c.pushSent = true
    void notifyInvite(callee, id).catch(() => {})
  }
}

export function connected(ws: Socket) {
  for (const other of sockets)
    if (other.data.uid === ws.data.uid && other.data.device === ws.data.device) {
      sockets.delete(other)
      other.close(4001)
    }
  if ([...sockets].filter(other => other.data.uid === ws.data.uid).length >= config.maxSocketsPerUser) {
    ws.close(1008)
    return
  }
  sockets.add(ws)
  const id = parties.get(ws.data.uid),
    c = id ? calls.get(id) : null
  if (
    c &&
    ['calling', 'ringing'].includes(c.state) &&
    (c.callee === ws.data.uid || c.device === ws.data.device)
  )
    emit(ws, view(c, ws))
}
export async function restore() {
  await db().query(
    "update web_calls set state='ended', reason=case when state='connecting' then 'failed_lock' else 'network' end, ended_at=now() where state in ('connecting','active')",
  )
  const { rows } = await db().query(
    "select c.*,coalesce('@'||u.handle,u.nomino_id) as from_label from web_calls c join users u on u.id=c.caller where state in ('calling','ringing') order by created_at",
  )
  for (const r of rows) {
    const created = new Date(r.created_at).getTime()
    const c: Leg = {
      id: r.id,
      caller: r.caller,
      callee: r.callee,
      from: r.from_label,
      target: r.target,
      device: r.caller_device,
      answerDevice: null,
      rate: String(r.rate),
      defaultRate: r.default_rate,
      state: r.state,
      created,
      activeAt: null,
      deadline: created + CALL.RING_TIMEOUT_MS,
      pushSent: true,
      ready: new Set(),
    }
    calls.set(c.id, c)
    parties.set(c.caller, c.id)
    if (c.callee && !parties.has(c.callee)) parties.set(c.callee, c.id)
    if (Date.now() >= c.deadline) await advance(c, 'server', 'timeout')
  }
}
export function disconnected(ws: Socket) {
  sockets.delete(ws)
}
export async function receive(ws: Socket, raw: string) {
  if (!sockets.has(ws)) return
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return error(ws, 'bad-request')
  }
  const parsed = message.safeParse(value)
  if (!parsed.success) return error(ws, 'bad-request')
  const m = parsed.data,
    uid = ws.data.uid
  if (m.t === 'call:invite') return invite(ws, m.callId, m.to)
  const c = calls.get(m.callId)
  if (!c) return error(ws, 'call-ended', m.callId)
  const caller = c.caller === uid && c.device === ws.data.device
  const callee = c.callee === uid && (!c.answerDevice || c.answerDevice === ws.data.device)
  if (!caller && !callee) return error(ws, 'invalid-call', m.callId)
  const actor = caller ? 'caller' : 'callee'
  if ((c.state === 'calling' || c.state === 'ringing') && Date.now() >= c.deadline) {
    await advance(c, 'server', 'timeout')
    return
  }
  if (c.state === 'connecting' && Date.now() >= c.deadline) {
    await advance(c, 'server', 'lock_timeout')
    return
  }
  if (m.t === 'rtc:stats') {
    if (c.state === 'active' && !(await rateLimited('media-stats', uid, 12, 60))) {
      // Selected ICE pair counters are cumulative, client-reported operational measurements.
      log.info('call media sample',{callId:c.id, participant:actor, relay:m.relay,
        bytesSent:m.sent, bytesReceived:m.received, rttMs:m.rttMs, jitterMs:m.jitterMs,
        packetsLost:m.packetsLost, packetsReceived:m.packetsReceived,
        concealedSamples:m.concealedSamples, totalSamplesReceived:m.totalSamplesReceived})
    }
    return
  }
  if (m.t === 'rtc:config') {
    if (c.state !== 'connecting' && c.state !== 'active') return error(ws, 'invalid-state', c.id)
    if (await rateLimited('turn', uid, 10, 60)) return error(ws, 'rate-limited', c.id)
    const creds = turnCredentialsFor(uid)
    log.info('web rtc config', { callId: c.id, actor, turn: creds.turn, servers: creds.iceServers.length })
    return emit(ws, { t: 'rtc:config', callId: c.id, ...creds })
  }
  if (m.t === 'rtc:offer' || m.t === 'rtc:answer' || m.t === 'rtc:ice') {
    if (
      (c.state !== 'connecting' && c.state !== 'active') ||
      (m.t === 'rtc:offer' && !caller) ||
      (m.t === 'rtc:answer' && caller)
    )
      return error(ws, 'invalid-state', c.id)
    const others = participants(c).filter((other) => other !== ws)
    if (m.t !== 'rtc:ice') log.info('web rtc signal', { callId: c.id, actor, type: m.t, deliveredTo: others.length })
    for (const other of others) emit(other, m)
    return
  }
  if (m.t === 'media:ready') {
    if (c.state === 'connecting' && c.rate === '0') {
      c.ready.add(uid)
      log.info('web media ready', { callId: c.id, actor, ready: c.ready.size })
      if (c.ready.size === 2) await advance(c, 'server', 'verified')
    }
    return
  }
  const event = (m.t === 'call:end' ? m.reason : m.t.slice(5)) as Event
  if (m.t === 'call:answer' && callee && (c.state === 'calling' || c.state === 'ringing')) {
    c.answerDevice = ws.data.device
    for (const other of devices(uid))
      if (other !== ws) emit(other, { t: 'call:answered_elsewhere', callId: c.id })
  }
  if (!(await advance(c, actor, event))) {
    if (m.t === 'call:delivered' && callee && c.state === 'ringing') return
    log.warn('invalid call transition', { state: c.state, event, actor })
    return error(ws, 'invalid-state', c.id)
  }
  // Until a rail passes its live gate, paid calls cannot enter active or enable media.
  if (c.state === 'connecting' && c.rate !== '0') await advance(c, 'server', 'lock_timeout')
}
export async function sweep() {
  const now = Date.now()
  for (const c of calls.values()) {
    if (c.state === 'active' && participants(c).length !== 2) {
      await advance(c, 'server', 'network')
      continue
    }
    if (c.state === 'active') continue
    if (now >= c.deadline) {
      await advance(c, 'server', c.state === 'connecting' ? 'lock_timeout' : 'timeout')
      continue
    }
    if (c.state === 'calling' && c.callee && !c.pushSent && now >= c.created + CALL.DELIVERY_ACK_MS) {
      c.pushSent = true
      void notifyInvite(c.callee, c.id).catch(() => {})
    }
  }
}
export function closeUser(uid: string) {
  for (const ws of devices(uid)) ws.close(4401)
}
export function pingPeers() {
  for (const ws of sockets) {
    if (Date.now() - ws.data.lastSeen >= CALL.PRESENCE_TTL_MS) ws.close(4401)
    else ws.ping()
  }
}
