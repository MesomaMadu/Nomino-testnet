import { randomUUID } from 'node:crypto'
import type { Hex } from 'viem'
import { db } from '../db/index.ts'

/** Call records. Every state change is one conditional statement plus an append-only event. */

export type CallState =
  | 'CREATED'
  | 'AWAITING_LOCK'
  | 'RINGING'
  | 'CONNECTING'
  | 'ACTIVE'
  | 'ENDING'
  | 'DECLINED'
  | 'MISSED'
  | 'CANCELLED'
  | 'FAILED'
  | 'EXPIRED'
  | 'SETTLING'
  | 'SETTLED'

/** States a call can still be live in. */
export const LIVE_STATES: CallState[] = ['CREATED', 'AWAITING_LOCK', 'RINGING', 'CONNECTING', 'ACTIVE']
/** Every way a call stops; each one is followed by SETTLING, then SETTLED (spec 8.5). */
export const STOPPED_STATES: CallState[] = ['ENDING', 'DECLINED', 'MISSED', 'CANCELLED', 'FAILED', 'EXPIRED']

/**
 * The state machine of spec 8.5. `transition()` refuses any move not listed here, so there is no
 * way for code (now or later) to skip SETTLING or leave a final state. The one deliberate
 * exception is `reopenForSettlement`, for a lock that lands after its call was settled.
 */
export const ALLOWED_TRANSITIONS: Record<CallState, CallState[]> = {
  CREATED: ['AWAITING_LOCK', 'CANCELLED', 'EXPIRED', 'FAILED'],
  AWAITING_LOCK: ['RINGING', 'CANCELLED', 'FAILED'],
  RINGING: ['CONNECTING', 'DECLINED', 'MISSED', 'CANCELLED', 'FAILED'],
  CONNECTING: ['ACTIVE', 'ENDING', 'FAILED'],
  ACTIVE: ['ENDING'],
  ENDING: ['SETTLING'],
  DECLINED: ['SETTLING'],
  MISSED: ['SETTLING'],
  CANCELLED: ['SETTLING'],
  FAILED: ['SETTLING'],
  EXPIRED: ['SETTLING'],
  SETTLING: ['SETTLED'],
  SETTLED: [],
}

export interface Call {
  id: string
  sessionId: Hex | null
  payerId: string
  payeeId: string
  payerAddress: string
  payeeAddress: string
  payeeHandle: string | null
  payerHandle: string | null
  ratePerSecond: bigint
  budget: bigint
  chainExpiry: number
  salt: Hex
  state: CallState
  endReason: string | null
  createdAt: Date
  connectedAt: Date | null
  endedAt: Date | null
  blocksPaid: number
  highestCumulative: bigint
  highestVoucherSig: Hex | null
  lockTx: string | null
  claimTx: string | null
  finalizeTx: string | null
}

interface Row {
  id: string
  session_id: string | null
  payer_id: string
  payee_id: string
  payer_address: string
  payee_address: string
  payee_handle: string | null
  payer_handle: string | null
  rate_per_second: string
  budget: string
  chain_expiry: string
  salt: string
  state: CallState
  end_reason: string | null
  created_at: Date
  connected_at: Date | null
  ended_at: Date | null
  blocks_paid: number
  highest_cumulative: string
  highest_voucher_sig: string | null
  lock_tx: string | null
  claim_tx: string | null
  finalize_tx: string | null
}

const SELECT = `
  select c.id,
         case when c.session_id is null then null else '0x' || encode(c.session_id, 'hex') end as session_id,
         c.payer_id, c.payee_id,
         p.address as payer_address, e.address as payee_address,
         e.handle as payee_handle, p.handle as payer_handle,
         c.rate_per_second, c.budget, c.chain_expiry,
         '0x' || encode(c.salt, 'hex') as salt,
         c.state, c.end_reason, c.created_at, c.connected_at, c.ended_at, c.blocks_paid,
         c.highest_cumulative,
         case when c.highest_voucher_sig is null then null else '0x' || encode(c.highest_voucher_sig, 'hex') end as highest_voucher_sig,
         c.lock_tx, c.claim_tx, c.finalize_tx
  from calls c
  join users p on p.id = c.payer_id
  join users e on e.id = c.payee_id`

const toCall = (r: Row): Call => ({
  id: r.id,
  sessionId: r.session_id as Hex | null,
  payerId: r.payer_id,
  payeeId: r.payee_id,
  payerAddress: r.payer_address,
  payeeAddress: r.payee_address,
  payeeHandle: r.payee_handle,
  payerHandle: r.payer_handle,
  ratePerSecond: BigInt(r.rate_per_second),
  budget: BigInt(r.budget),
  chainExpiry: Number(r.chain_expiry),
  salt: r.salt as Hex,
  state: r.state,
  endReason: r.end_reason,
  createdAt: r.created_at,
  connectedAt: r.connected_at,
  endedAt: r.ended_at,
  blocksPaid: r.blocks_paid,
  highestCumulative: BigInt(r.highest_cumulative),
  highestVoucherSig: r.highest_voucher_sig as Hex | null,
  lockTx: r.lock_tx,
  claimTx: r.claim_tx,
  finalizeTx: r.finalize_tx,
})

const hexBuf = (h: string) => Buffer.from(h.replace(/^0x/, ''), 'hex')

export async function logEvent(callId: string, type: string, data?: Record<string, unknown>) {
  await db().query('insert into call_events (call_id, type, data) values ($1, $2, $3)', [
    callId,
    type,
    data ? JSON.stringify(data) : null,
  ])
}

export async function createCall(p: {
  payerId: string
  payeeId: string
  ratePerSecond: bigint
  budget: bigint
  chainExpiry: number
  salt: Hex
}): Promise<string> {
  const id = randomUUID()
  await db().query(
    `insert into calls (id, payer_id, payee_id, rate_per_second, budget, chain_expiry, state, salt)
     values ($1, $2, $3, $4, $5, $6, 'CREATED', $7)`,
    [id, p.payerId, p.payeeId, p.ratePerSecond.toString(), p.budget.toString(), p.chainExpiry, hexBuf(p.salt)],
  )
  await logEvent(id, 'created', { budget: p.budget.toString(), rate: p.ratePerSecond.toString() })
  return id
}

export async function getCall(id: string): Promise<Call | null> {
  const { rows } = await db().query<Row>(`${SELECT} where c.id = $1`, [id])
  return rows[0] ? toCall(rows[0]) : null
}

export interface TransitionFields {
  endReason?: string
  sessionId?: Hex
  lockTx?: string
  claimTx?: string
  finalizeTx?: string
  connectedAt?: Date
  endedAt?: Date
}

/**
 * Atomic state change: succeeds only if the call is currently in one of `from`.
 * Returns false when another path already moved it (idempotent callers just stop).
 */
export async function transition(
  id: string,
  from: CallState[],
  to: CallState,
  fields: TransitionFields = {},
  event?: { type: string; data?: Record<string, unknown> },
): Promise<boolean> {
  // Only predecessors the state machine allows can move to `to`; anything else is rejected outright.
  const legal = from.filter((f) => ALLOWED_TRANSITIONS[f].includes(to))
  if (legal.length === 0) return false
  const sets = ['state = $3']
  const vals: unknown[] = [id, legal, to]
  const add = (col: string, v: unknown) => {
    vals.push(v)
    sets.push(`${col} = $${vals.length}`)
  }
  if (fields.endReason !== undefined) add('end_reason', fields.endReason)
  if (fields.sessionId !== undefined) add('session_id', hexBuf(fields.sessionId))
  if (fields.lockTx !== undefined) add('lock_tx', fields.lockTx)
  if (fields.claimTx !== undefined) add('claim_tx', fields.claimTx)
  if (fields.finalizeTx !== undefined) add('finalize_tx', fields.finalizeTx)
  if (fields.connectedAt !== undefined) add('connected_at', fields.connectedAt)
  if (fields.endedAt !== undefined) add('ended_at', fields.endedAt)
  // The state change and its log line are one statement, so a call can never change state
  // without leaving a record (the log is the only way state changes, spec 8.5).
  vals.push(event?.type ?? `state:${to}`, event?.data ? JSON.stringify(event.data) : null)
  const typeParam = vals.length - 1
  const dataParam = vals.length
  const res = await db().query(
    `with moved as (
       update calls set ${sets.join(', ')} where id = $1 and state = any($2) returning id
     )
     insert into call_events (call_id, type, data) select id, $${typeParam}, $${dataParam}::jsonb from moved`,
    vals,
  )
  return (res.rowCount ?? 0) > 0
}

/**
 * A lock that lands after its call was already settled as "nothing to move" (the wallet was slow,
 * the receipt late) reopens the call so the worker refunds it. Only a SETTLED call can reopen.
 */
export async function reopenForSettlement(id: string, why: string): Promise<boolean> {
  const res = await db().query(
    `with moved as (update calls set state = 'SETTLING' where id = $1 and state = 'SETTLED' returning id)
     insert into call_events (call_id, type, data) select id, 'reopened', $2::jsonb from moved`,
    [id, JSON.stringify({ why })],
  )
  return (res.rowCount ?? 0) > 0
}

/** Records a settlement transaction hash without changing state. */
export async function setTx(id: string, column: 'claim_tx' | 'finalize_tx', hash: string) {
  await db().query(`update calls set ${column} = $2 where id = $1`, [id, hash])
}

/** Voucher write (R9): a single conditional statement, so the stored highest only ever increases. */
export async function recordVoucher(id: string, cumulative: bigint, signature: Hex, blocks: number): Promise<boolean> {
  const res = await db().query(
    `update calls
     set highest_cumulative = $2, highest_voucher_sig = $3, blocks_paid = $4
     where id = $1 and highest_cumulative < $2`,
    [id, cumulative.toString(), hexBuf(signature), blocks],
  )
  return (res.rowCount ?? 0) > 0
}

export async function listCallsForUser(userId: string, limit = 50): Promise<Call[]> {
  const { rows } = await db().query<Row>(
    `${SELECT} where c.payer_id = $1 or c.payee_id = $1 order by c.created_at desc limit $2`,
    [userId, limit],
  )
  return rows.map(toCall)
}

/** On boot: every call that was live cannot be resumed (spec 8.1). */
export async function liveCallsAtBoot(): Promise<Call[]> {
  const { rows } = await db().query<Row>(
    `${SELECT} where c.state = any($1)`,
    [LIVE_STATES],
  )
  return rows.map(toCall)
}

export async function unsettledCalls(): Promise<Call[]> {
  const { rows } = await db().query<Row>(`${SELECT} where c.state = any($1)`, [[...STOPPED_STATES, 'SETTLING']])
  return rows.map(toCall)
}
