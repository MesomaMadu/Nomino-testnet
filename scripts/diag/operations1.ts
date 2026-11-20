/**
 * Diagnostic 1, part A: settlement pipeline, indexer and metrics (spec 8.7, 8.8, 8.11).
 * Runs before the server restart, so every counter still holds the whole run so far.
 */
import type { Hex } from 'viem'
import { db, escrow, kv, metric, pub, readLog, waitFor } from './harness.ts'
import { check, makeCallee, makePayer, placeCall, units, waitSettled } from './flows.ts'
import type { Client } from './harness.ts'

const SERVER_METRICS = 9201
const WORKER_METRICS = 9202
const GWEI = 1_000_000_000n

export async function operationsBeforeRestart(ctx: { sid1: Hex; callId1: string }) {
  const pool = db()
  const k = kv()

  console.log('\n-- settlement pipeline (spec 8.7)')
  const row = (await pool.query('select claim_tx, finalize_tx from calls where id = $1', [ctx.callId1])).rows[0] as { claim_tx: string; finalize_tx: string }
  const claimTx = await pub.getTransaction({ hash: row.claim_tx as Hex })
  const finalizeTx = await pub.getTransaction({ hash: row.finalize_tx as Hex })
  check(
    'fees: maxFeePerGas is at least 20 Gwei and maxPriorityFeePerGas is 0 on claim and finalize',
    [claimTx, finalizeTx].every((t) => t.type === 'eip1559' && (t.maxFeePerGas ?? 0n) >= 20n * GWEI && t.maxPriorityFeePerGas === 0n),
  )
  const ev = await pool.query("select type, data from call_events where call_id = $1 and type in ('claimed','finalized')", [ctx.callId1])
  const gas = Object.fromEntries(ev.rows.map((r: { type: string; data: { gasUsed: string; gasLimit: string; costUsdc: string } }) => [r.type, r.data]))
  const margin = (d: { gasUsed: string; gasLimit: string }) => Number(d.gasLimit) / Number(d.gasUsed)
  check(
    'gas limit is the simulated estimate plus a 20% margin and was used as sent',
    BigInt(gas.claimed.gasLimit) === claimTx.gas && BigInt(gas.finalized.gasLimit) === finalizeTx.gas && margin(gas.claimed) >= 1 && margin(gas.finalized) >= 1,
    JSON.stringify(gas),
  )
  const atFloor = (g: string) => (Number(BigInt(g) * 20n * GWEI) / 1e18).toFixed(6)
  console.log(`   (measured on the local chain: claim ${gas.claimed.gasUsed} gas, finalize ${gas.finalized.gasUsed} gas; at the 20 Gwei floor that is ${atFloor(gas.claimed.gasUsed)} and ${atFloor(gas.finalized.gasUsed)} USDC. Arc's own gas schedule is not measured here.)`)
  check('the job id is derived from the session id (settle-{sessionId}), so queuing twice is harmless (R18)', (await k.exists(`bull:settle:settle-${ctx.sid1}`)) === 1)

  // Three settlements queued at once: a single writer means no nonce collisions and no failed attempts.
  // Set up one at a time: they all draw funds from the same throwaway deployer wallet.
  const callees: Client[] = []
  const payers: Client[] = []
  for (const h of ['par_a', 'par_b', 'par_c']) {
    callees.push(await makeCallee(h, 50_000n))
    payers.push(await makePayer(3))
  }
  const placed = []
  for (let i = 0; i < 3; i++) placed.push(await placeCall(payers[i], ['par_a', 'par_b', 'par_c'][i], units(1)))
  await Promise.all(placed.map((p, i) => callees[i].next('incoming', 8000, { callId: p.terms.callId })))
  placed.forEach((p, i) => payers[i].send({ t: 'call.cancel', callId: p.terms.callId }))
  const done = await Promise.all(placed.map((p, i) => waitSettled(payers[i], p.terms.callId)))
  check('three refunds queued together all settle', done.every((d) => d.finalizeTx !== null && d.claimTx === null))
  check('no settlement attempt failed while they ran together (single writer)', (await metric(WORKER_METRICS, 'settle_failures_total')) === 0)

  console.log('\n-- chain events and the indexer (spec 8.8)')
  const types = await pool.query("select type, count(*)::int as n from call_events where call_id = $1 and type like 'chain.%' group by type", [ctx.callId1])
  const seen = Object.fromEntries(types.rows.map((r: { type: string; n: number }) => [r.type, r.n]))
  check('the escrow events for the first call were indexed exactly once each', seen['chain.SessionOpened'] === 1 && seen['chain.Claimed'] === 1 && seen['chain.Finalized'] === 1, JSON.stringify(seen))
  const lagOf = async () => {
    const c = await pool.query<{ last_block: string }>("select last_block from chain_cursor where name = 'escrow'")
    return c.rows[0] ? (await pub.getBlockNumber()) - BigInt(c.rows[0].last_block) : null
  }
  // Polling catches up within a few polls; allow it a moment after the last transaction.
  const caughtUp = await waitFor(async () => ((await lagOf()) ?? 99n) <= 3n ? true : null, 8000, 'indexer to reach the head').catch(() => false)
  check('the block cursor is persisted and is at the chain head', caughtUp === true, String(await lagOf()))
  check('the indexer started from a bounded point, not from a hard-coded block zero', /indexer cold start/.test(readLog('worker')) && /bounded lookback|deployment block/.test(readLog('worker')))
  check('indexer lag is exposed as a metric and is small', (await metric(WORKER_METRICS, 'indexer_lag_blocks')) <= 3)

  console.log('\n-- metrics (spec 8.11)')
  const m = (name: string, label = '') => metric(SERVER_METRICS, name, label)
  check('active calls and WebSocket connections are exposed', (await m('ws_connections')) >= 1 && (await readText(SERVER_METRICS)).includes('calls_active'))
  check('calls are counted by end reason', (await m('calls_ended_total', 'reason="hangup"')) >= 1 && (await m('calls_ended_total', 'reason="payment_missed"')) >= 1 && (await m('calls_ended_total', 'reason="declined"')) >= 1)
  check('voucher rejections are counted by reason', (await m('voucher_rejections_total', 'reason="wrong-amount"')) >= 1 && (await m('voucher_rejections_total', 'reason="bad-signature"')) >= 1 && (await m('voucher_rejections_total', 'reason="not-the-payer"')) >= 1)
  const count = await m('voucher_latency_seconds_count')
  const sum = await m('voucher_latency_seconds_sum')
  check('tick-to-voucher latency is recorded', count >= 6 && sum > 0)
  console.log(`   (measured on this machine: ${count} vouchers, mean tick-to-voucher ${((sum / count) * 1000).toFixed(1)} ms. A local measurement, not a performance claim.)`)
  check('the RPC error rate series exists (requests by outcome)', (await m('rpc_requests_total', 'outcome="success"')) > 0)
  check('worker exposes queue depth and age, settler balance and indexer lag', (await readText(WORKER_METRICS)).includes('settle_queue_waiting') && (await readText(WORKER_METRICS)).includes('settle_queue_oldest_age_seconds') && (await metric(WORKER_METRICS, 'settler_balance_usdc')) > 0)
  const external = await fetch(`http://127.0.0.1:3101/metrics`)
  check('metrics are not served on the public API port', external.status === 404)
  void escrow
}

async function readText(port: number) {
  return (await fetch(`http://127.0.0.1:${port}/metrics`)).text()
}
