import type { Hex } from 'viem'
import { config } from '../config.ts'
import { escrowAddress } from '../chain/escrow.ts'
import { recordVoucher } from '../ledger/calls.ts'
import { alert, log } from '../log.ts'
import { inc, observe } from '../metrics.ts'
import { mirror, send, type Live } from '../signaling/rooms.ts'
import { AMOUNT_PATTERN, blockAmount, recoverVoucherSigner } from './vouchers.ts'

/**
 * Block billing, paid in advance (spec 8.6). Ticks fire on a fixed schedule measured from the
 * moment both sides connected, on the monotonic clock (R6). Each tick asks the caller for the
 * voucher of block `seq`, due(seq) = rate x TICK x seq (cumulative). A voucher that misses its
 * DEADLINE counts as a miss; MISSED_LIMIT consecutive misses end the call. A cumulative voucher
 * for a later block also covers any earlier unpaid one, so one miss can be caught up.
 */

export interface BillingHost {
  end(live: Live, reason: string): Promise<void>
}

export function startBilling(live: Live, host: BillingHost) {
  live.connectedMono = performance.now()
  live.connectedWall = Date.now()
  live.missed = 0
  void sendTick(live, 1, host).catch((error) => log.error('first tick failed', { callId: live.id, error }))
}

async function sendTick(live: Live, seq: number, host: BillingHost) {
  if (live.state !== 'ACTIVE' || live.ending) return
  const due = blockAmount(live.rate, live.tick, seq)
  if (due > live.budget) return host.end(live, 'budget_exhausted')
  // The block must finish before the on-chain session expires, so a claim stays possible.
  const blockEndsAt = (live.connectedWall ?? Date.now()) + seq * live.tick * 1000
  if (blockEndsAt > live.expiry * 1000) return host.end(live, 'expiry')

  live.outstanding = { seq, cumulative: due, at: performance.now() }
  send(live.payer, { t: 'tick', callId: live.id, seq, due: due.toString() })
  // The callee sees that a payment authorisation is pending (spec 10.5).
  send(live.payee, { t: 'call.state', callId: live.id, state: 'ACTIVE', awaitingPayment: true })

  clearTimeout(live.timers.deadline)
  live.timers.deadline = setTimeout(() => onDeadline(live, seq, host), config.paymentTimeoutMs)

  // Block seq+1 is asked for when block seq ends: connectedAt + seq x TICK.
  const nextAt = (live.connectedMono ?? performance.now()) + seq * live.tick * 1000
  clearTimeout(live.timers.bill)
  live.timers.bill = setTimeout(
    () => void sendTick(live, seq + 1, host).catch((error) => log.error('tick failed', { callId: live.id, error })),
    Math.max(0, nextAt - performance.now()),
  )
  await mirror(live).catch(() => undefined)
}

function onDeadline(live: Live, seq: number, host: BillingHost) {
  if (live.state !== 'ACTIVE' || live.ending) return
  if (live.blocksPaid >= seq) return // paid in time (or covered by a later cumulative voucher)
  live.missed += 1
  void mirror(live).catch(() => undefined)
  if (live.missed >= config.missedLimit) void host.end(live, 'payment_missed')
}

export interface VoucherMessage {
  seq: number
  cumulative: string
  sig: string
}

const recentRejections: number[] = []
let lastRejectionAlert = 0

/** Counts a refused voucher; a sudden burst of refusals is itself an alert (spec 8.11). */
function noteRejection(reason: string) {
  inc('voucher_rejections_total', { reason })
  const now = Date.now()
  recentRejections.push(now)
  while (recentRejections.length > 0 && now - recentRejections[0] > 60_000) recentRejections.shift()
  if (recentRejections.length > config.rejectionAlertPerMinute && now - lastRejectionAlert > 60_000) {
    lastRejectionAlert = now
    alert('voucher_rejections_spike', { lastMinute: recentRejections.length })
  }
}

/** Spec 6.4 hot path with its metrics: rejections by reason, and tick-to-voucher latency. */
export async function handleVoucher(live: Live, sender: string, msg: VoucherMessage): Promise<string | null> {
  const askedAt = live.outstanding?.seq === msg.seq ? live.outstanding.at : undefined
  const code = await verifyVoucher(live, sender, msg)
  if (code) noteRejection(code)
  else if (askedAt !== undefined) observe('voucher_latency_seconds', (performance.now() - askedAt) / 1000)
  return code
}

/** Returns an error code, or null when the voucher was accepted and stored. */
async function verifyVoucher(live: Live, sender: string, msg: VoucherMessage): Promise<string | null> {
  // 2. ACTIVE, sender is the payer, sequence number is the one outstanding.
  if (live.state !== 'ACTIVE' || live.ending) return 'invalid-state'
  if (sender !== live.payer) return 'not-the-payer'
  const out = live.outstanding
  if (!out || msg.seq !== out.seq) return 'unexpected-voucher'
  // 3. The amount must equal what the server requested for this block, exactly (R8).
  if (!AMOUNT_PATTERN.test(msg.cumulative) || BigInt(msg.cumulative) !== out.cumulative) return 'wrong-amount'
  if (!live.sessionId) return 'invalid-state'
  // 4. Local signature recovery, compared to the payer address.
  const signer = await recoverVoucherSigner(escrowAddress(), live.sessionId, out.cumulative, msg.sig as Hex)
  if (signer !== live.payer) return 'bad-signature'
  // 5. Store only if higher than the stored highest (R9): one conditional statement.
  const stored = await recordVoucher(live.id, out.cumulative, msg.sig as Hex, out.seq)
  if (!stored) return 'stale-voucher'

  if (live.outstanding === out) live.outstanding = undefined
  live.blocksPaid = out.seq
  live.highest = out.cumulative
  live.missed = 0
  // Both sides see the running total: the payer what was authorised, the callee what is owed.
  const update = {
    t: 'call.state',
    callId: live.id,
    state: 'ACTIVE',
    blocksPaid: out.seq,
    paid: out.cumulative.toString(),
    awaitingPayment: false,
  }
  send(live.payer, update)
  send(live.payee, update)
  await mirror(live).catch(() => undefined)
  return null
}
