// Offline capacity model. It neither signs authorizations nor submits settlement requests.
import { CALL } from '../packages/shared/src/config/call.ts'
import { pathToFileURL } from 'node:url'

export function project(seconds, concurrent) {
  for (const input of [seconds, concurrent])
    if (!Number.isSafeInteger(input) || input <= 0 || input > 1_000_000) throw Error('invalid-dimensions')
  const ticks = Math.ceil(seconds * 1000 / CALL.TICK_MS)
  return {
    seconds, concurrent, ticks,
    gatewaySettles: concurrent * ticks,
    gatewayAveragePerSecond: concurrent * ticks / seconds,
    escrowOffchainVouchers: concurrent * ticks,
    escrowOpens: concurrent, escrowFinalSettles: concurrent,
    mediaSamplesBothSides: 2 * concurrent * Math.ceil(seconds * 1000 / CALL.MEDIA_SAMPLE_MS),
  }
}

// Compare cumulative and discrete replay semantics using synthetic, already verified intervals.
// A failed interval stays unbilled. No catch-up billing after an interruption.
export function simulate(rail, budget, rate, ticks) {
  if (!['escrow','gateway'].includes(rail) || budget < 0n || rate <= 0n) throw Error('invalid-scenario')
  const receipts = new Map()
  let billed = 0n
  for (const tick of ticks) {
    if (receipts.has(tick.id)) continue
    const ok = tick.funded && tick.acknowledged && tick.healthy && tick.durationMs > 0 &&
      Number.isSafeInteger(tick.durationMs) && tick.durationMs <= CALL.TICK_MS
    const units = ok ? BigInt(Math.floor(tick.durationMs / 1000)) * rate : 0n
    const accepted = billed + units <= budget ? units : 0n
    billed += accepted
    receipts.set(tick.id, rail === 'gateway' ? accepted : billed)
  }
  const paid = [...receipts.values()].reduce((sum,value) =>
    rail === 'gateway' ? sum + value : value > sum ? value : sum, 0n)
  return { paid, unused: budget - paid }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log('Modeled volumes only. No live throughput or settlement measurement.')
  console.table([1,100,1000,10000].map(calls => project(1800,calls)))
}
