import type { Address } from 'viem'
import { Amount, formatUsdc, gasTokenToUsdc, usdcToGasToken } from '../../../src/onchain-money.ts'
import { ARC_TESTNET_CHAIN_ID, GRACE_SECONDS, deriveSessionId } from '../../../packages/shared/src/voucher.ts'
import { chainClient } from '../../server/src/chain/client.ts'
import { readSession } from '../../server/src/chain/escrow.ts'
import { config } from '../../server/src/config.ts'
import { db, kv } from '../../server/src/db/index.ts'
import { settleQueue } from '../../server/src/ledger/queue.ts'
import { alert, log } from '../../server/src/log.ts'
import { inc, setGauge } from '../../server/src/metrics.ts'

/**
 * Operations loops (spec 8.7 and 8.11): settler gas balance, settlement queue depth and age,
 * sessions that approach (or pass) expiry + GRACE while unsettled, and the reconciliation job.
 * Alerts are structured log lines plus a counter; a repeated condition alerts once per window.
 */

const REPEAT_SECONDS = 600

/** Alert at most once per (name, key) per window, so a stuck condition does not flood. */
async function alertOnce(name: string, key: string, fields: Record<string, unknown>, windowSeconds = REPEAT_SECONDS) {
  const first = await kv().set(`alertlock:${name}:${key}`, '1', 'EX', windowSeconds, 'NX')
  if (first === 'OK') alert(name, { subject: key, ...fields })
}

async function chainNow(): Promise<number> {
  return Number((await chainClient().getBlock({ blockTag: 'latest' })).timestamp)
}

/** The settler pays gas in USDC (native, 18 decimals). Keep a small balance and warn when it runs low. */
export async function checkSettlerBalance(settler: Address) {
  const native = await chainClient().getBalance({ address: settler })
  const display = formatUsdc(gasTokenToUsdc(ARC_TESTNET_CHAIN_ID, Amount.fromRaw(native, 18)).raw)
  setGauge('settler_balance_usdc', Number(display))
  const floor = usdcToGasToken(ARC_TESTNET_CHAIN_ID, Amount.fromRaw(config.settlerLowBalanceUnits, 6))
  if (native < floor.raw) await alertOnce('settler_balance_low', settler, { balanceUsdc: display })
}

export async function checkQueue() {
  const q = settleQueue()
  const counts = await q.getJobCounts('waiting', 'delayed', 'active', 'failed')
  setGauge('settle_queue_waiting', (counts.waiting ?? 0) + (counts.delayed ?? 0))
  const pending = [...(await q.getJobs(['waiting', 'delayed'], 0, 20))]
  const oldest = pending.reduce<number | null>((min, j) => (min === null || j.timestamp < min ? j.timestamp : min), null)
  setGauge('settle_queue_oldest_age_seconds', oldest === null ? 0 : Math.max(0, Math.floor((Date.now() - oldest) / 1000)))
}

/**
 * Any call still unsettled close to expiry + GRACE is about to lose its claim window, and once
 * past it the payer can reclaim. Both are alerts (spec 8.7, reclaim fallback).
 */
export async function checkOverdue() {
  const now = await chainNow()
  const rows = await db().query<{ id: string; chain_expiry: string; payer_address: string; salt: string; state: string }>(
    `select c.id, c.chain_expiry, u.address as payer_address, encode(c.salt, 'hex') as salt, c.state
       from calls c join users u on u.id = c.payer_id
      where c.state in ('ENDING','DECLINED','MISSED','CANCELLED','FAILED','EXPIRED','SETTLING')`,
  )
  let overdue = 0
  for (const r of rows.rows) {
    const deadline = Number(r.chain_expiry) + GRACE_SECONDS
    const sessionId = deriveSessionId(r.payer_address as Address, `0x${r.salt}`)
    if (now > deadline) {
      overdue += 1
      await alertOnce('reclaim_available', r.id, { callId: r.id, sessionId, state: r.state })
    } else if (deadline - now <= config.reclaimWarningSeconds) {
      await alertOnce('settlement_overdue', r.id, { callId: r.id, sessionId, secondsLeft: deadline - now })
    }
  }
  setGauge('sessions_reclaimable', overdue)
}

/**
 * Reconciliation: every recently settled call's on-chain `claimed` must equal its stored
 * highest voucher. Any difference is an alert. Calls whose claim window was knowingly missed
 * have already raised their own alert and are skipped.
 */
export async function reconcile(): Promise<{ checked: number; mismatches: number }> {
  const rows = await db().query<{ id: string; highest: string; payer_address: string; salt: string }>(
    `select c.id, c.highest_cumulative::text as highest, u.address as payer_address, encode(c.salt, 'hex') as salt
       from calls c join users u on u.id = c.payer_id
      where c.state = 'SETTLED' and c.highest_cumulative > 0
        and c.ended_at > now() - interval '24 hours'
        and not exists (select 1 from call_events e where e.call_id = c.id and e.type = 'claim_window_missed')
      order by c.ended_at desc limit 200`,
  )
  let mismatches = 0
  for (const r of rows.rows) {
    const sessionId = deriveSessionId(r.payer_address as Address, `0x${r.salt}`)
    const onchain = await readSession(sessionId)
    const stored = BigInt(r.highest)
    if (!onchain || onchain.claimed !== stored) {
      mismatches += 1
      alert('reconcile_mismatch', { callId: r.id, sessionId, stored: stored.toString(), onchain: onchain?.claimed.toString() ?? 'no-session' })
    }
  }
  setGauge('reconcile_mismatches', mismatches)
  inc('reconcile_runs_total')
  log.info('reconciliation finished', { checked: rows.rows.length, mismatches })
  return { checked: rows.rows.length, mismatches }
}
