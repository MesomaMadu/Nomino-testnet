/**
 * Diagnostic 1, part B: sessions, logs, headers, rate limits, reconciliation, alerts, the
 * restart of the worker, and the reclaim fallback (spec 8.7 to 8.11). Runs last because the
 * reclaim scenario moves the local chain's clock forward.
 */
import { createHash } from 'node:crypto'
import { BASE, Client, ORIGIN, settlerKey, db, escrow, kv, metric, onchainSession, pub, readLog, sleep, startWorker, stopWorker, test, usdcBalance, waitFor } from './harness.ts'
import { check, makeCallee, makePayer, mine, placeCall, sessionIdOf, units, waitSettled } from './flows.ts'
import { escrowAbi, settler } from './harness.ts'

const WORKER_METRICS = 9202
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex')
const ZERO = '0x0000000000000000000000000000000000000000'

export async function operationsAtEnd(ctx: { alice: Client; callId1: string }) {
  const pool = db()
  const k = kv()

  console.log('\n-- sessions, headers and logs (spec 8.10)')
  const sx = new Client()
  await sx.login()
  const sid = sx.cookie.split('=')[1]
  const redisKey = `sess:${sha256(sid)}`
  check('GET /me works with the new session', (await sx.api('GET', '/me')).status === 200)
  await k.pexpire(redisKey, 5000)
  await sx.api('GET', '/me')
  const renewed = await k.pttl(redisKey)
  check('idle expiry is sliding: use renews the window (30 minutes by default)', renewed > 1_700_000 && renewed <= 1_800_000, String(renewed))
  await k.pexpire(redisKey, 1)
  await sleep(60)
  check('an idle session is refused after its idle window', (await sx.api('GET', '/me')).status === 401)

  const sy = new Client()
  await sy.login()
  const keyY = `sess:${sha256(sy.cookie.split('=')[1])}`
  const stored = JSON.parse((await k.get(keyY))!) as { createdAt: number }
  stored.createdAt = Date.now() - 13 * 3600 * 1000
  await k.set(keyY, JSON.stringify(stored), 'KEEPTTL')
  check('absolute expiry: a session older than 12 hours is refused and removed even if recently used', (await sy.api('GET', '/me')).status === 401 && (await k.exists(keyY)) === 0)

  const sz = new Client()
  await sz.login()
  await sz.api('POST', '/auth/logout')
  check('logout destroys the server-side session', (await k.exists(`sess:${sha256(sz.cookie.split('=')[1])}`)) === 0 && (await sz.api('GET', '/me')).status === 401)

  const h = await fetch(`${BASE}/healthz`)
  const rid = h.headers.get('x-request-id') ?? ''
  check('every response carries a request id', /^[0-9a-f-]{36}$/.test(rid))
  check(
    'security headers: Permissions-Policy (microphone for self only), CSP, Referrer-Policy, nosniff, no-store',
    (h.headers.get('permissions-policy') ?? '').includes('microphone=(self)') &&
      (h.headers.get('content-security-policy') ?? '').includes("default-src 'none'") &&
      h.headers.get('referrer-policy') === 'no-referrer' &&
      h.headers.get('x-content-type-options') === 'nosniff' &&
      h.headers.get('cache-control') === 'no-store',
  )
  const bad = await fetch(`${BASE}/auth/verify`, { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN }, body: '{bad' })
  const badText = await bad.text()
  check('a malformed request gets a short typed error, no stack trace', bad.status === 400 && !/stack|\bat \w|node_modules|\.ts:/.test(badText) && badText.length < 80, badText)

  console.log('\n-- rate limits per account (spec 8.10)')
  const flood = await makePayer(1)
  const codes: number[] = []
  for (let i = 0; i < 12; i++) codes.push((await flood.api('POST', '/calls', { payee: 'nobody_here', budget: '1000000' })).status)
  check('POST /calls is limited per account: ten attempts a minute, then 429', codes.slice(0, 10).every((c) => c === 404) && codes.slice(10).every((c) => c === 429), codes.join(','))
  const harasser = await makePayer(3)
  const rings: number[] = []
  for (let i = 0; i < 5; i++) {
    const r = await harasser.api<{ callId: string }>('POST', '/calls', { payee: 'alice', budget: '1000000' })
    rings.push(r.status)
    if (r.status === 200) {
      harasser.send({ t: 'call.cancel', callId: r.body.callId })
      await harasser.next('ended', 4000, { callId: r.body.callId })
    }
  }
  check('ring attempts are limited per payer and callee pair (four a minute)', rings.slice(0, 4).every((c) => c === 200) && rings[4] === 429, rings.join(','))

  console.log('\n-- reconciliation and alerts (spec 8.11)')
  await pool.query('update calls set highest_cumulative = highest_cumulative + 1 where id = $1', [ctx.callId1])
  await waitFor(() => Promise.resolve(readLog('worker').includes('"reconcile_mismatch"') || null), 12000, 'reconcile mismatch alert')
  check('reconciliation alerts when on-chain claimed differs from the stored highest voucher', readLog('worker').includes(ctx.callId1) && (await metric(WORKER_METRICS, 'reconcile_mismatches')) >= 1)
  await pool.query('update calls set highest_cumulative = highest_cumulative - 1 where id = $1', [ctx.callId1])
  await waitFor(async () => ((await metric(WORKER_METRICS, 'reconcile_mismatches')) === 0 ? true : null), 12000, 'reconcile back to clean')
  check('after the data is consistent again the reconciliation runs clean', true)

  await test.setBalance({ address: settler.address, value: 10n ** 15n })
  await waitFor(() => Promise.resolve(readLog('worker').includes('"settler_balance_low"') || null), 12000, 'low balance alert')
  check('a low settler gas balance raises an alert and the balance is exposed', (await metric(WORKER_METRICS, 'settler_balance_usdc')) < 0.1)
  await test.setBalance({ address: settler.address, value: 10n ** 21n })

  console.log('\n-- the worker restarts without losing its place')
  const cursorOf = async () => BigInt((await pool.query<{ last_block: string }>("select last_block from chain_cursor where name = 'escrow'")).rows[0].last_block)
  const rowsOf = async () => (await pool.query<{ n: number }>("select count(*)::int as n from call_events where type like 'chain.%'")).rows[0].n
  const cursorBefore = await cursorOf()
  const rowsBefore = await rowsOf()
  await stopWorker()
  await startWorker()
  await sleep(3000)
  const cursorAfter = await cursorOf()
  const rowsAfter = await rowsOf()
  check('the cursor survives a restart and nothing is indexed twice', cursorAfter >= cursorBefore && rowsAfter === rowsBefore, `${cursorBefore}->${cursorAfter}, ${rowsBefore}->${rowsAfter}`)

  console.log('\n-- settlement that cannot succeed, and the payer escape hatch (spec 8.7)')
  const erin = await makeCallee('erin', 50_000n)
  const pz = await makePayer(5)
  const startBalance = await usdcBalance(pz.address)
  const { terms } = await placeCall(pz, 'erin', units(1))
  const sessionId = sessionIdOf(pz, terms)
  await erin.next('incoming', 8000, { callId: terms.callId })
  // The callee removes the platform settler, so finalize can no longer be sent by the worker.
  await mine(await erin.wallet.writeContract({ address: escrow, abi: escrowAbi, functionName: 'setSettler', args: [ZERO] }))
  pz.send({ t: 'call.cancel', callId: terms.callId })
  await waitFor(() => Promise.resolve(readLog('worker').includes('"settlement_failing"') || null), 15000, 'settlement failing alert')
  const stuck = await pz.api<{ state: string }>('GET', `/calls/${terms.callId}`)
  check('a revert is classified, alerted at once, and the call stays unsettled', stuck.body.state === 'SETTLING' && readLog('worker').includes('NotPayeeOrSettler') && (await metric(WORKER_METRICS, 'settle_failures_total', 'kind="permanent"')) >= 1)
  check('the payer cannot reclaim before expiry + grace', await pz.wallet.writeContract({ address: escrow, abi: escrowAbi, functionName: 'reclaim', args: [sessionId] }).then(() => false, () => true))

  const session = await onchainSession(sessionId)
  const now = (await pub.getBlock()).timestamp
  await test.increaseTime({ seconds: Number(session.expiry - now) + 3600 + 120 })
  await test.mine({ blocks: 1 })
  await waitFor(() => Promise.resolve(readLog('worker').includes('"reclaim_available"') || null), 15000, 'reclaim alert')
  check('a session past expiry + grace raises a reclaim alert', readLog('worker').includes(terms.callId))
  await mine(await pz.wallet.writeContract({ address: escrow, abi: escrowAbi, functionName: 'reclaim', args: [sessionId] }))
  const settled = await waitSettled(pz, terms.callId)
  check('the payer got the whole budget back', (await usdcBalance(pz.address)) === startBalance && settled.state === 'SETTLED')
  const ev = await pool.query("select type, data from call_events where call_id = $1 and (type = 'chain.Reclaimed' or data->>'note' = 'reclaimed_by_payer')", [terms.callId])
  check('the indexer saw the reclaim and closed the call', ev.rows.length === 2)

  console.log('\n-- logs never hold secrets (spec 8.10)')
  const logs = readLog('server') + '\n' + readLog('worker')
  const secrets = [...Client.all.flatMap((c) => [c.cookie.split('=')[1] ?? '', c.key]), settlerKey, 'diag-turn-secret'].filter((x) => x.length > 8)
  check('no session cookie, wallet key, settler key or TURN secret appears in any log line', secrets.every((x) => !logs.includes(x)))
  const lines = logs.split('\n').filter((l) => l.trim() && !/ExperimentalWarning|--trace-warnings|\(Use `node/.test(l))
  const structured = lines.every((l) => {
    try {
      const j = JSON.parse(l) as { level?: string; ts?: string }
      return Boolean(j.level && j.ts)
    } catch {
      return false
    }
  })
  check('every log line is structured JSON with a timestamp and level', structured, lines.find((l) => !l.startsWith('{')) ?? '')
  check('request lines carry the request id returned to the client', logs.includes(rid))
}
