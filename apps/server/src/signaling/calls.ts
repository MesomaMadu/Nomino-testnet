import { alert, log } from '../log.ts'
import { inc } from '../metrics.ts'
import type { Hex } from 'viem'
import { config } from '../config.ts'
import { kv } from '../db/index.ts'
import { verifyLock } from '../chain/escrow.ts'
import {
  LIVE_STATES,
  STOPPED_STATES,
  getCall,
  liveCallsAtBoot,
  transition,
  unsettledCalls,
  type Call,
  type CallState,
} from '../ledger/calls.ts'
import { enqueueSettle } from '../ledger/queue.ts'
import { handleVoucher, startBilling, type VoucherMessage } from '../metering/index.ts'
import { busyCallee, callOf, clearTimers, lives, mirror, peers, seconds, send, type Live } from './rooms.ts'
import { turnCredentialsFor } from './turn.ts'

/**
 * Call lifecycle (spec 8.5):
 *   CREATED -> AWAITING_LOCK -> RINGING -> CONNECTING -> ACTIVE -> ENDING -> SETTLING -> SETTLED
 * and from any live state straight to DECLINED / MISSED / CANCELLED / FAILED / EXPIRED, each then
 * SETTLING -> SETTLED so the lock is always refunded. Every move is one conditional database
 * update that also writes call_events, so two racing paths can never both win.
 */

const billingHost = { end: (live: Live, reason: string) => endCall(live, reason) }

/** The state a call stops in, given why it stopped and where it was. */
function stopState(live: Live, reason: string): CallState {
  if (reason === 'declined') return 'DECLINED'
  if (reason === 'no_answer') return 'MISSED'
  if (reason === 'canceled') return 'CANCELLED'
  if (reason === 'lock_timeout') return live.state === 'CREATED' ? 'EXPIRED' : 'FAILED'
  if (live.state === 'ACTIVE') return 'ENDING' // hangup, budget_exhausted, payment_missed, heartbeat_lost, expiry, server_restart
  if (reason === 'hangup' && live.state === 'CONNECTING') return 'ENDING'
  return 'FAILED' // lock_failed:*, connect_timeout, callee_offline, callee_busy, lost connection before ACTIVE
}

/** The wallet became part of another call while this one was being set up. */
export class AlreadyInCall extends Error {
  constructor() {
    super('already-in-call')
  }
}

/** Called by the HTTP layer right after it stored a CREATED call. */
export async function registerLive(call: Call): Promise<Live> {
  const live: Live = {
    id: call.id,
    payer: call.payerAddress,
    payee: call.payeeAddress,
    payerId: call.payerId,
    payeeId: call.payeeId,
    payerHandle: call.payerHandle,
    payeeHandle: call.payeeHandle,
    state: 'CREATED',
    rate: call.ratePerSecond,
    budget: call.budget,
    expiry: call.chainExpiry,
    sessionId: null,
    tick: config.tickSeconds,
    media: new Set(),
    missed: 0,
    blocksPaid: 0,
    highest: 0n,
    ending: false,
    iceCount: {},
    timers: {},
  }
  // No await between this check and the registration below: a ring that arrived while the HTTP
  // layer was busy has already claimed this wallet, and the wallet cannot be in two calls.
  if (callOf.has(live.payer) || busyCallee.has(live.payer)) throw new AlreadyInCall()
  live.timers.lock = setTimeout(() => void endCall(live, 'lock_timeout'), config.lockTimeoutMs)
  lives.set(live.id, live)
  callOf.set(live.payer, live.id)
  await mirror(live).catch((error) => log.warn('mirroring a new call failed', { callId: live.id, error }))
  return live
}

/** Spec steps 3-4: the client reports its lock transaction; the server checks it against chain data (R7). */
export async function submitLock(payer: string, callId: string, txHash: Hex): Promise<{ ok: boolean; code?: string }> {
  const live = lives.get(callId)
  const call = await getCall(callId)
  if (!live || !call || call.payerAddress !== payer) return { ok: false, code: 'not-found' }
  if (call.state === 'AWAITING_LOCK' && call.lockTx === txHash) return { ok: true }
  const moved = await transition(callId, ['CREATED'], 'AWAITING_LOCK', { lockTx: txHash })
  if (!moved) return { ok: false, code: 'invalid-state' }
  live.state = 'AWAITING_LOCK'
  void (async () => {
    const result = await verifyLock(call, txHash).catch(() => ({ ok: false as const, reason: 'verify_error' }))
    if (live.ending) return
    if (!result.ok) return endCall(live, `lock_failed:${result.reason}`)
    clearTimeout(live.timers.lock)
    live.sessionId = result.sessionId
    const ringing = await transition(callId, ['AWAITING_LOCK'], 'RINGING', { sessionId: result.sessionId })
    if (!ringing) return
    // The call may have been cancelled or its owner may have left while the database answered.
    // endCall already ran for it (and will settle the lock), so nothing may ring.
    if (live.ending) return
    live.state = 'RINGING'
    await ring(live)
  })().catch((error) => log.error('lock verification flow failed', { callId, error }))
  return { ok: true }
}

async function ring(live: Live) {
  if (live.ending) return
  if (!peers.has(live.payee)) return endCall(live, 'callee_offline')
  // Busy when ringing or talking, and also when the callee has an outgoing call of their own.
  const other = callOf.get(live.payee)
  if (busyCallee.has(live.payee) || (other !== undefined && other !== live.id)) return endCall(live, 'callee_busy')
  busyCallee.set(live.payee, live.id)
  callOf.set(live.payee, live.id)
  live.timers.ring = setTimeout(() => void endCall(live, 'no_answer'), config.ringTimeoutMs)
  send(live.payer, { t: 'call.state', callId: live.id, state: 'RINGING', to: live.payeeHandle ?? live.payee })
  send(live.payee, {
    t: 'call.ring',
    callId: live.id,
    from: live.payerHandle ?? live.payer,
    ratePerSecond: live.rate.toString(),
    blockSeconds: live.tick,
    budget: live.budget.toString(),
  })
  await mirror(live).catch(() => undefined)
}

export async function accept(peerAddress: string, live: Live) {
  if (peerAddress !== live.payee || live.state !== 'RINGING' || live.ending) return 'invalid-state'
  const moved = await transition(live.id, ['RINGING'], 'CONNECTING')
  if (!moved || live.ending) return 'invalid-state'
  clearTimeout(live.timers.ring)
  live.state = 'CONNECTING'
  live.timers.connect = setTimeout(() => void endCall(live, 'connect_timeout'), config.connectTimeoutMs)
  // Each side gets its own short-lived relay credentials (spec step 6).
  for (const [address, userId] of [[live.payer, live.payerId], [live.payee, live.payeeId]] as const) {
    send(address, {
      t: 'call.state',
      callId: live.id,
      state: 'CONNECTING',
      blockSeconds: live.tick,
      iceServers: turnCredentialsFor(userId).iceServers,
    })
  }
  await mirror(live).catch(() => undefined)
  return null
}

export async function decline(peerAddress: string, live: Live) {
  if (peerAddress !== live.payee || live.state !== 'RINGING') return 'invalid-state'
  await endCall(live, 'declined')
  return null
}

/** call.cancel: only the caller, and only before the call connects. */
export async function cancel(peerAddress: string, live: Live) {
  if (peerAddress !== live.payer) return 'not-the-payer'
  if (live.state === 'CONNECTING' || live.state === 'ACTIVE') return 'invalid-state'
  await endCall(live, 'canceled')
  return null
}

/** call.end: either participant, once the call is connecting or active. */
export async function end(live: Live) {
  if (live.state !== 'CONNECTING' && live.state !== 'ACTIVE') return 'invalid-state'
  await endCall(live, 'hangup')
  return null
}

/** Spec step 6: the moment BOTH clients report media.connected starts the meter. */
export async function mediaConnected(peerAddress: string, live: Live) {
  if (live.state !== 'CONNECTING' || live.ending) return 'invalid-state'
  live.media.add(peerAddress)
  if (!(live.media.has(live.payer) && live.media.has(live.payee))) return null
  const moved = await transition(live.id, ['CONNECTING'], 'ACTIVE', { connectedAt: new Date() })
  if (!moved || live.ending) return null
  clearTimeout(live.timers.connect)
  live.state = 'ACTIVE'
  const payload = { t: 'call.state', callId: live.id, state: 'ACTIVE', blockSeconds: live.tick, blocksPaid: 0, paid: '0', budget: live.budget.toString() }
  send(live.payer, payload)
  send(live.payee, payload)
  startBilling(live, billingHost)
  return null
}

export async function voucher(peerAddress: string, live: Live, msg: VoucherMessage) {
  return handleVoucher(live, peerAddress, msg)
}

/** The stopping update, retried a few times: a brief database error must not leave the call looking live. */
async function stopRow(id: string, to: CallState, reason: string): Promise<boolean> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await transition(id, LIVE_STATES, to, { endReason: reason, endedAt: new Date() })
    } catch (error) {
      if (attempt >= 4) {
        alert('call_stop_failed', { subject: id, reason })
        throw error // the reaper ends it once the database is back
      }
      await new Promise((r) => setTimeout(r, 250 * attempt))
    }
  }
}

/**
 * Stops a call exactly once and hands it to the settlement worker (spec steps 8-9). Nothing in
 * here may throw to the caller: a database or Redis hiccup is logged, the payer lock is still
 * released, and the call is picked up again by the worker's periodic sweep.
 */
export async function endCall(live: Live, reason: string): Promise<void> {
  if (live.ending) return
  live.ending = true
  clearTimers(live)
  const to = stopState(live, reason)
  inc('calls_ended_total', { reason: reason.split(':')[0] ?? reason, state: to })
  const elapsed = seconds(live)
  lives.delete(live.id)
  if (busyCallee.get(live.payee) === live.id) busyCallee.delete(live.payee)
  for (const a of [live.payer, live.payee]) if (callOf.get(a) === live.id) callOf.delete(a)

  let moved = false
  let amount = live.highest
  try {
    moved = await stopRow(live.id, to, reason)
    const call = await getCall(live.id)
    if (call) amount = call.highestCumulative
  } catch (error) {
    log.error('ending a call failed', { callId: live.id, reason, error })
  } finally {
    // Release the one-call-per-payer lock (R10) only if it still belongs to this call.
    const lockKey = `lock:payer:${live.payer}`
    await kv()
      .get(lockKey)
      .then((owner) => (owner === live.id ? kv().del(lockKey) : undefined))
      .catch((error) => log.warn('releasing the payer lock failed', { callId: live.id, error }))
  }

  const payload = { t: 'call.state', callId: live.id, state: to, reason, seconds: elapsed, amount: amount.toString() }
  send(live.payer, payload)
  send(live.payee, payload)
  await kv().del(`call:${live.id}`).catch(() => undefined)
  if (!moved) return
  try {
    await transition(live.id, [to], 'SETTLING')
    await enqueueSettle(live.id)
  } catch (error) {
    log.error('queueing settlement failed; the worker sweep will retry', { callId: live.id, error })
  }
}

/** A socket closed or went silent: whatever call that wallet was in is over. */
export async function onPeerGone(address: string) {
  const id = callOf.get(address)
  const live = id ? lives.get(id) : undefined
  if (!live) return
  // Before the call connects, the caller leaving is a cancel; the callee leaving is a miss.
  if (live.state === 'ACTIVE') return endCall(live, 'heartbeat_lost')
  if (live.state === 'RINGING' && address === live.payee) return endCall(live, 'no_answer')
  if (address === live.payer && live.state !== 'CONNECTING') return endCall(live, 'canceled')
  return endCall(live, 'heartbeat_lost')
}

/**
 * Spec 8.1: on boot, calls left in CONNECTING or ACTIVE become ENDING (server_restart) and their
 * highest voucher is queued for settlement. Calls that had not connected yet cannot be resumed
 * either, so they stop as FAILED and their lock is refunded the same way.
 */
export async function recoverOnBoot(): Promise<{ ended: number; requeued: number }> {
  let ended = 0
  for (const call of await liveCallsAtBoot()) {
    if (await stopOrphan(call, 'server_restart')) ended++
  }
  let requeued = 0
  for (const call of await unsettledCalls()) {
    if (STOPPED_STATES.includes(call.state)) await transition(call.id, [call.state], 'SETTLING').catch(() => false)
    // One bad row must never stop the others, or keep the server from starting.
    await enqueueSettle(call.id).catch((error) => log.error('could not queue settlement', { callId: call.id, error }))
    requeued++
  }
  return { ended, requeued }
}

/** Stops a call row that has no live call behind it (after a restart, or a failed stop) and queues its refund. */
async function stopOrphan(call: Call, reason: string): Promise<boolean> {
  try {
    const to: CallState = call.state === 'CONNECTING' || call.state === 'ACTIVE' ? 'ENDING' : 'FAILED'
    const moved = await transition(call.id, LIVE_STATES, to, { endReason: reason, endedAt: new Date() })
    if (!moved) return false
    await transition(call.id, [to], 'SETTLING')
    await enqueueSettle(call.id)
    await kv().del(`call:${call.id}`)
    const lockKey = `lock:payer:${call.payerAddress}`
    if ((await kv().get(lockKey)) === call.id) await kv().del(lockKey)
    return true
  } catch (error) {
    log.error('stopping an orphaned call failed', { callId: call.id, error })
    return false
  }
}

/**
 * A call row in a live state with no live call in memory is an orphan (its stop failed, or its
 * setup did). Only rows older than a minute are touched, so a call still being created is never
 * reaped. Single server instance, so memory is the truth for what is live.
 */
export async function reapOrphans(): Promise<number> {
  let reaped = 0
  for (const call of await liveCallsAtBoot()) {
    if (lives.has(call.id) || Date.now() - call.createdAt.getTime() < 60_000) continue
    if (await stopOrphan(call, 'orphaned')) reaped++
  }
  return reaped
}

/** A call row whose setup was refused after it was stored: cancel it so nothing is left looking live. */
export async function cancelUnregistered(id: string): Promise<void> {
  try {
    if (await transition(id, ['CREATED'], 'CANCELLED', { endReason: 'canceled', endedAt: new Date() })) {
      await transition(id, ['CANCELLED'], 'SETTLING')
      await enqueueSettle(id)
    }
  } catch (error) {
    log.error('cancelling a refused call failed', { callId: id, error })
  }
}
