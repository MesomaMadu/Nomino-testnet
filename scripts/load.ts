/**
 * Stage 3 load test (spec 13.2, 8.9): many concurrent calls, each answering a voucher request
 * every block. Real server, worker, Postgres, Redis and escrow on a throwaway local chain.
 *   LOAD_CALLS=30 bun run load        (30 calls, 1 second blocks, 10 blocks each)
 * The numbers it prints are measurements from this machine, not performance claims.
 */
process.env.DIAG_TICK_SECONDS = '1'
process.env.DIAG_PAYMENT_TIMEOUT_MS = '800'

import { Client, setup, sleep, teardown, usdcBalance } from './diag/harness.ts'
import { answerAndConnect, check, makeCallee, makePayer, payBlocks, placeCall, summary, units, waitSettled } from './diag/flows.ts'

const CALLS = Number(process.env.LOAD_CALLS ?? 30)
const BLOCKS = 10
const RATE = 50_000n

/** Fraction of observations at or below `le` seconds, read from a Prometheus histogram. */
function histogram(text: string, name: string) {
  const buckets: [number, number][] = []
  let count = 0
  let sum = 0
  for (const line of text.split('\n')) {
    const b = new RegExp(`^${name}_bucket\\{le="([^"]+)"\\} (\\S+)`).exec(line)
    if (b && b[1] !== '+Inf') buckets.push([Number(b[1]), Number(b[2])])
    if (line.startsWith(`${name}_count `)) count = Number(line.split(' ')[1])
    if (line.startsWith(`${name}_sum `)) sum = Number(line.split(' ')[1])
  }
  const within = (le: number) => (count === 0 ? 0 : (buckets.filter(([x]) => x <= le).pop()?.[1] ?? 0) / count)
  return { count, mean: count ? sum / count : 0, within }
}

await setup()
console.log(`environment ready; setting up ${CALLS} callees and payers...`)

try {
  const callees: Client[] = []
  const payers: Client[] = []
  for (let i = 0; i < CALLS; i++) {
    callees.push(await makeCallee(`load_${i}`, RATE))
    payers.push(await makePayer(5))
  }

  const t0 = performance.now()
  const placed = await Promise.all(payers.map((p, i) => placeCall(p, `load_${i}`, units(1))))
  console.log(`   ${CALLS} locks verified and ringing in ${((performance.now() - t0) / 1000).toFixed(1)} s`)
  await Promise.all(payers.map((p, i) => answerAndConnect(p, callees[i], placed[i].terms.callId)))

  const paidAt = performance.now()
  const results = await Promise.allSettled(payers.map((p, i) => payBlocks(p, placed[i].terms, BLOCKS)))
  const secs = (performance.now() - paidAt) / 1000
  const ok = results.filter((r) => r.status === 'fulfilled').length
  check(`${CALLS} concurrent calls each paid ${BLOCKS} blocks on schedule`, ok === CALLS, `${ok}/${CALLS}`)
  console.log(`   ${CALLS * BLOCKS} vouchers in ${secs.toFixed(1)} s = ${((CALLS * BLOCKS) / secs).toFixed(1)} vouchers/s`)

  payers.forEach((p, i) => p.send({ t: 'call.end', callId: placed[i].terms.callId }))
  const settled = await Promise.all(payers.map((p, i) => waitSettled(p, placed[i].terms.callId, 90_000)))
  check('every call settled with its claim and finalize', settled.every((s) => s.claimTx && s.finalizeTx))
  const owed = BigInt(BLOCKS) * RATE
  const right = await Promise.all(settled.map(async (_, i) => (await usdcBalance(callees[i].address)) >= owed))
  check('every callee received at least what was authorised', right.every(Boolean))

  await sleep(500)
  const text = await (await fetch('http://127.0.0.1:9201/metrics')).text()
  const lat = histogram(text, 'voucher_latency_seconds')
  const rejected = /voucher_rejections_total\S* (\d+)/.exec(text)
  console.log(
    `   measured: ${lat.count} vouchers, mean tick-to-voucher ${(lat.mean * 1000).toFixed(1)} ms, ` +
      `${(lat.within(0.1) * 100).toFixed(1)}% within 100 ms, ${(lat.within(0.5) * 100).toFixed(1)}% within 500 ms`,
  )
  check('no voucher was rejected under load', !rejected)
  check('no call was cut for missed payments', !/calls_ended_total\{reason="payment_missed"/.test(text))
} catch (e) {
  console.error('\nLOAD TEST ABORTED:', e instanceof Error ? e.stack : e)
  check('load test ran to completion', false, e instanceof Error ? e.message : String(e))
} finally {
  teardown()
}

const { failures, total } = summary()
console.log(failures === 0 ? `\nall ${total} checks passed` : `\n${failures} of ${total} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
