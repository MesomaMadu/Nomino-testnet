import type { Address, Hex } from 'viem'
import { callEscrowAbi } from '../../../src/abi/callEscrow.ts'
import { deriveSessionId } from '../../../packages/shared/src/voucher.ts'
import { chainClient } from '../../server/src/chain/client.ts'
import { escrowAddress } from '../../server/src/chain/escrow.ts'
import { config } from '../../server/src/config.ts'
import { db } from '../../server/src/db/index.ts'
import { STOPPED_STATES, getCall, reopenForSettlement } from '../../server/src/ledger/calls.ts'
import { enqueueSettle } from '../../server/src/ledger/queue.ts'
import { finish } from './settle.ts'
import { alert, log } from '../../server/src/log.ts'
import { inc, setGauge } from '../../server/src/metrics.ts'

/**
 * Event indexer (spec 8.8). It polls getLogs from a block cursor kept in chain_cursor and never
 * relies on WebSocket subscriptions. It reads only the escrow's own events (SessionOpened,
 * Claimed, Finalized, Reclaimed, SettlerSet) and never USDC Transfer logs, which avoids the
 * double-emitter trap. Events are applied in block order, not timestamp order.
 *
 * Cold start: without a stored cursor it starts at the escrow's deployment block
 * (ESCROW_DEPLOY_BLOCK) or, when that is unknown, a bounded lookback from the chain head. It never
 * starts from block 0.
 */

const CURSOR = 'escrow'
const EVENT_NAMES = ['SessionOpened', 'Claimed', 'Finalized', 'Reclaimed', 'SettlerSet'] as const

async function readCursor(): Promise<bigint | null> {
  const r = await db().query<{ last_block: string }>('select last_block from chain_cursor where name = $1', [CURSOR])
  return r.rows[0] ? BigInt(r.rows[0].last_block) : null
}

async function writeCursor(block: bigint) {
  await db().query(
    `insert into chain_cursor (name, last_block) values ($1, $2)
     on conflict (name) do update set last_block = greatest(chain_cursor.last_block, excluded.last_block)`,
    [CURSOR, block.toString()],
  )
}

/** Writes one chain event onto a call's log, once per (tx, log index). */
async function recordFor(callId: string, type: string, logKey: string, data: Record<string, unknown>): Promise<boolean> {
  const res = await db().query(
    `insert into call_events (call_id, type, data)
     select $1, $2, $3::jsonb
     where not exists (select 1 from call_events where call_id = $1 and type = $2 and data->>'logKey' = $4)`,
    [callId, type, JSON.stringify({ ...data, logKey }), logKey],
  )
  return (res.rowCount ?? 0) > 0 // false when this exact log was already recorded (a replayed batch)
}

/** Records one chain event against the call that owns the session. Null when no call has it yet. */
async function record(sessionId: Hex, type: string, logKey: string, data: Record<string, unknown>): Promise<string | null> {
  const found = await db().query<{ id: string }>("select id from calls where session_id = decode($1, 'hex')", [sessionId.slice(2)])
  const callId = found.rows[0]?.id
  if (!callId) return null
  await recordFor(callId, type, logKey, data)
  return callId
}

/**
 * A SessionOpened nobody reported: the lock landed after its call was cancelled or timed out
 * (slow wallet, late receipt). Find the call by its terms and, if it was already settled as
 * "nothing to move", reopen it so the worker refunds the budget.
 */
async function lateLock(sessionId: Hex, args: Record<string, unknown>, logKey: string, data: Record<string, unknown>) {
  const rows = await db().query<{ id: string }>(
    `select c.id from calls c join users p on p.id = c.payer_id
     where p.address = $1 and c.chain_expiry = $2 and c.budget = $3 order by c.created_at desc limit 10`,
    [String(args.payer).toLowerCase(), String(args.expiry), String(args.budget)],
  )
  for (const row of rows.rows) {
    const call = await getCall(row.id)
    if (!call || deriveSessionId(call.payerAddress as Address, call.salt) !== sessionId) continue
    const fresh = await recordFor(call.id, 'chain.SessionOpened', logKey, data)
    // From here on the session belongs to this call, so its Claimed, Finalized and Reclaimed events attach too.
    await db().query("update calls set session_id = decode($2, 'hex') where id = $1 and session_id is null", [call.id, sessionId.slice(2)])
    if (!fresh) return // a replayed batch: already handled
    if (call.state === 'SETTLED') {
      // Only a call that was settled as "nothing to move" can have an unrefunded lock behind it.
      const noSession = await db().query(
        "select 1 from call_events where call_id = $1 and type = 'settled' and data->>'note' = 'no_session' limit 1",
        [call.id],
      )
      if (noSession.rowCount && (await reopenForSettlement(call.id, 'the lock landed after the call was settled'))) {
        alert('late_lock_refunding', { subject: call.id })
        await enqueueSettle(call.id)
      }
    } else if (STOPPED_STATES.includes(call.state) || call.state === 'SETTLING') {
      await enqueueSettle(call.id) // already stopped: make sure the refund is queued
    }
    return
  }
}

export interface IndexerStatus {
  cursor: bigint
  head: bigint
  lag: bigint
  backfilling: boolean
}

let lastAlertAt = 0

/** One polling pass: index everything between the cursor and the head, in bounded batches. */
export async function indexOnce(): Promise<IndexerStatus> {
  const client = chainClient()
  const head = await client.getBlockNumber()
  const stored = await readCursor()
  let from: bigint
  if (stored === null) {
    const lookbackStart = head > config.indexer.lookbackBlocks ? head - config.indexer.lookbackBlocks : 0n
    const configured = config.indexer.deployBlock
    const usable = configured !== undefined && configured <= head
    if (configured !== undefined && !usable) {
      // A deployment block ahead of the chain head belongs to another chain or a stale setting.
      log.warn('ESCROW_DEPLOY_BLOCK is ahead of the chain head; using the bounded lookback instead', { configured: configured.toString(), head: head.toString() })
    }
    from = usable ? configured : lookbackStart
    log.info('indexer cold start', { from: from.toString(), head: head.toString(), source: usable ? 'deployment block' : 'bounded lookback' })
  } else {
    from = stored + 1n
  }

  let cursor = stored ?? from - 1n
  const backfilling = head - cursor > config.indexer.lookbackBlocks
  if (backfilling) log.info('indexer backfilling', { blocksRemaining: (head - cursor).toString() })

  while (from <= head) {
    const to = from + config.indexer.batchBlocks - 1n > head ? head : from + config.indexer.batchBlocks - 1n
    const all = await client.getContractEvents({ abi: callEscrowAbi, address: escrowAddress(), fromBlock: from, toBlock: to })
    const logs = all.filter((x) => (EVENT_NAMES as readonly string[]).includes(x.eventName))
    // Block number first, then position inside the block. Never block.timestamp.
    logs.sort((a, b) => (a.blockNumber === b.blockNumber ? Number(a.logIndex) - Number(b.logIndex) : a.blockNumber > b.blockNumber ? 1 : -1))
    for (const entry of logs) {
      const name = entry.eventName
      const args = entry.args as unknown as Record<string, unknown>
      inc('chain_events_total', { event: name })
      if (name === 'SettlerSet') continue // global registry change, nothing to attach to a call
      const sessionId = args.id as Hex
      const logKey = `${entry.transactionHash}:${entry.logIndex}`
      const data = { block: entry.blockNumber?.toString(), tx: entry.transactionHash }
      const callId = await record(sessionId, `chain.${name}`, logKey, data)
      if (!callId && name === 'SessionOpened') await lateLock(sessionId, args, logKey, data)
      // The payer used the escape hatch: nothing is left for the worker to do.
      if (name === 'Reclaimed' && callId) {
        await finish(callId, { type: 'settled', data: { note: 'reclaimed_by_payer', refund: String(args.refund) } })
      }
    }
    cursor = to
    await writeCursor(cursor) // persisted after every batch, so a restart resumes here
    from = to + 1n
  }

  const lag = head - cursor
  setGauge('indexer_lag_blocks', Number(lag))
  if (lag > config.indexer.lagAlertBlocks && Date.now() - lastAlertAt > 60_000) {
    lastAlertAt = Date.now()
    alert('indexer_lag_high', { lag: lag.toString() })
  }
  return { cursor, head, lag, backfilling }
}
