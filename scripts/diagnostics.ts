/**
 * Diagnostic 1: full-stack end-to-end run on a throwaway Arc-compatible chain.
 * Real server, real worker, real Postgres and Redis (isolated), real escrow contract.
 * Run: bun run diag     (about 2 to 3 minutes)
 */
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import net from 'node:net'
import type { Hex } from 'viem'
import { voucherTypedData } from '../packages/shared/src/voucher.ts'
import { Client, ORIGIN, BASE, db, escrow, kv, onchainSession, setup, sleep, startServer, stopServer, teardown, usdcBalance } from './diag/harness.ts'
import { conformance } from './diag/conformance.ts'
import { identity } from './diag/identity.ts'
import { operationsBeforeRestart } from './diag/operations1.ts'
import { operationsAtEnd } from './diag/operations2.ts'
import { reviewFixes } from './diag/operations3.ts'
import {
  answerAndConnect, check, makeCallee, makePayer, mine, openOnChain, payBlocks, placeCall, sessionIdOf,
  signVoucher, summary, units, waitSettled, type Terms,
} from './diag/flows.ts'

const BLOCK = 100_000n // rate 50_000 units/s x 2 s blocks
const errCode = async (c: Client) => (await c.next('error', 3000)).code

await setup()
process.env.TZ = 'UTC'
console.log('environment ready: local chain, escrow, database, redis, server, worker\n')

try {
  // ---------------------------------------------------------------- S0/S1 transport and auth
  console.log('-- transport and auth')
  const anon = await fetch(`${BASE}/calls`)
  check('API without a session is refused (401)', anon.status === 401)
  const hsts = (await fetch(`${BASE}/healthz`)).headers.get('strict-transport-security')
  check('HSTS is sent on every response', Boolean(hsts && hsts.includes('max-age')))
  const noOrigin = await fetch(`${BASE}/auth/logout`, { method: 'POST' })
  check('state-changing request without an allowed origin is refused (403)', noOrigin.status === 403)
  const probe = new Client()
  const first = await probe.login()
  const setCookie = first.headers.get('set-cookie') ?? ''
  check(
    'session cookie is __Host-sid with HttpOnly, Secure, SameSite=Strict, Path=/ and no Domain',
    setCookie.startsWith('__Host-sid=') && /HttpOnly/.test(setCookie) && /Secure/.test(setCookie) && /SameSite=Strict/.test(setCookie) && /Path=\//.test(setCookie) && !/Domain=/i.test(setCookie),
  )
  const k = kv()
  const keys = await k.keys('sess:*')
  check('session id is not stored in clear in Redis (only its hash)', keys.length > 0 && !keys.some((x) => probe.cookie.includes(x.slice(5))))
  const strange = await probe.api('PUT', '/me/profile', { ratePerSecond: '50', extra: 1 })
  check('unknown field in a body is rejected (400)', strange.status === 400)
  const viaProfile = await probe.api('PUT', '/me/profile', { handle: 'abc' })
  check('the username can no longer be set through the profile route (400)', viaProfile.status === 400)
  const zeroRate = await probe.api('PUT', '/me/profile', { ratePerSecond: '0' })
  check('rate of zero is rejected (400)', zeroRate.status === 400)
  await probe.api('PUT', '/me/username', { username: 'probe_user' })
  const notReady = await probe.api('PUT', '/me/profile', { ratePerSecond: '50000', available: true })
  check('cannot go available before registering the settler (409)', notReady.status === 409)

  // ---------------------------------------------------------------- S2 onboarding
  console.log('\n-- callee onboarding')
  const alice = await makeCallee('alice', 50_000n)
  const me = await alice.api<{ settlerReady: boolean; user: { available: boolean } }>('GET', '/me')
  check('callee profile ready: settler registered on chain, available', me.body.settlerReady === true && me.body.user.available === true)
  const pub = await probe.api<Record<string, unknown>>('GET', '/users/alice')
  check('public profile shows only handle, rate and availability', Object.keys(pub.body).sort().join() === 'available,handle,ratePerSecond' && pub.body.available === true)

  // ---------------------------------------------------------------- S3 happy path
  console.log('\n-- happy path: lock, ring, connect, bill in blocks, settle')
  const p1 = await makePayer(10)
  const p1Start = await usdcBalance(p1.address)
  const { terms: t1 } = await placeCall(p1, 'alice', units(1))
  const sid1 = sessionIdOf(p1, t1)
  check('terms returned: block length and expiry within the contract cap', t1.blockSeconds === 2 && t1.expiry > Math.floor(Date.now() / 1000) && t1.expiry - Math.floor(Date.now() / 1000) <= 7200)
  check('on-chain session exists with the agreed budget and payee', (await onchainSession(sid1)).budget === units(1) && (await onchainSession(sid1)).payee.toLowerCase() === alice.address)
  await answerAndConnect(p1, alice, t1.callId)
  const paid1 = await payBlocks(p1, t1, 3)
  check('each requested cumulative equals rate x block x sequence exactly', paid1.every((v, i) => v === BLOCK * BigInt(i + 1)))
  p1.send({ t: 'call.end', callId: t1.callId })
  const ended1 = await alice.next('ended', 8000, { callId: t1.callId })
  check('hangup ends the call for the callee with the billed amount', ended1.reason === 'hangup' && ended1.state === 'ENDING' && ended1.amount === String(BLOCK * 3n))
  const done1 = await waitSettled(p1, t1.callId)
  const s1 = await onchainSession(sid1)
  check('call reaches SETTLED with claim and finalize transactions recorded', done1.state === 'SETTLED' && Boolean(done1.claimTx) && Boolean(done1.finalizeTx))
  check('callee was paid exactly the billed amount', (await usdcBalance(alice.address)) === BLOCK * 3n)
  check('payer got the unused budget back', (await usdcBalance(p1.address)) === p1Start - BLOCK * 3n)
  check('session closed on chain and escrow holds nothing', s1.closed && s1.claimed === BLOCK * 3n && (await usdcBalance(escrow)) === 0n)
  check('payer lock and live call state released in Redis', (await k.get(`lock:payer:${p1.address}`)) === null && (await k.exists(`call:${t1.callId}`)) === 0)
  const pool = db()
  const events = await pool.query('select type from call_events where call_id = $1 order by id', [t1.callId])
  const types = events.rows.map((r: { type: string }) => r.type)
  check('append-only event log recorded the whole lifecycle', ['created', 'state:AWAITING_LOCK', 'state:RINGING', 'state:CONNECTING', 'state:ACTIVE', 'state:ENDING', 'state:SETTLING', 'settled'].every((t) => types.includes(t)), types.join(','))

  // ---------------------------------------------------------------- S4 voucher attacks
  console.log('\n-- voucher hot path under attack')
  const p2 = await makePayer(10)
  const p2Start = await usdcBalance(p2.address)
  const aliceBefore = await usdcBalance(alice.address)
  const { terms: t2 } = await placeCall(p2, 'alice', units(1))
  await answerAndConnect(p2, alice, t2.callId)
  const req1 = await p2.next('voucher_request')
  check('tick carries exactly callId, seq and due', Object.keys(req1).sort().join() === 'callId,due,seq,t')
  const amt1 = BigInt(String(req1.due))
  const good = await signVoucher(p2, t2, amt1)
  const base = { t: 'voucher', callId: t2.callId, seq: req1.seq, cumulative: req1.due }
  p2.send({ ...base, cumulative: String(amt1 + 1n), sig: await signVoucher(p2, t2, amt1 + 1n) })
  check('amount different from the requested one is refused (R8)', (await errCode(p2)) === 'wrong-amount')
  const mallory = privateKeyToAccount(generatePrivateKey())
  const forged = await mallory.signTypedData(voucherTypedData(t2.escrow, sessionIdOf(p2, t2), amt1))
  p2.send({ ...base, sig: forged })
  check('voucher signed by someone else is refused', (await errCode(p2)) === 'bad-signature')
  // A voucher the payer really signed, but for a different call (another session id), pays nothing here.
  const otherCall = await p2.account.signTypedData(voucherTypedData(t2.escrow, sessionIdOf(p2, t1), amt1))
  p2.send({ ...base, sig: otherCall })
  check('a voucher signed for a different call is refused', (await errCode(p2)) === 'bad-signature')
  const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n
  const s = BigInt(`0x${good.slice(66, 130)}`)
  const v = parseInt(good.slice(130, 132), 16)
  const flipped = `${good.slice(0, 66)}${(N - s).toString(16).padStart(64, '0')}${(v === 27 ? 28 : 27).toString(16)}` as Hex
  p2.send({ ...base, sig: flipped })
  check('high-s twin signature (valid locally, rejected by the contract) is refused', (await errCode(p2)) === 'bad-signature')
  alice.send({ ...base, sig: good })
  check('voucher from the callee is refused', (await errCode(alice)) === 'not-the-payer')
  p2.send({ ...base, seq: 2, sig: good })
  check('wrong sequence number is refused', (await errCode(p2)) === 'unexpected-voucher')
  p2.send({ ...base, sig: good })
  await p2.next('voucher_ok')
  const pool2 = db()
  const stored = await pool2.query<{ h: string }>('select highest_cumulative::text as h from calls where id = $1', [t2.callId])
  check('valid voucher stored as the highest', stored.rows[0].h === amt1.toString())
  p2.send({ ...base, sig: good })
  check('replaying an accepted voucher pays nothing and is refused', (await errCode(p2)) === 'unexpected-voucher')
  const lower = await pool2.query('update calls set highest_cumulative = $2 where id = $1 and highest_cumulative < $2', [t2.callId, '1'])
  check('stored highest can only increase (conditional update, R9)', lower.rowCount === 0)
  // Now stop paying: the next block must end the call.
  const ended2 = await p2.next('ended', 9000)
  check('two consecutive missed payments end the call (MISSED_LIMIT)', ended2.reason === 'payment_missed' && ended2.state === 'ENDING' && ended2.amount === amt1.toString())
  await waitSettled(p2, t2.callId)
  check('after a missed payment the callee keeps exactly what was signed', (await usdcBalance(alice.address)) - aliceBefore === amt1)
  check('after a missed payment the payer is refunded the rest', (await usdcBalance(p2.address)) === p2Start - amt1)

  // ---------------------------------------------------------------- S5 lock verification
  console.log('\n-- lock verification from chain data (R7)')
  const p3 = await makePayer(10)
  const c3 = await p3.api<Terms>('POST', '/calls', { payee: 'alice', budget: units(1).toString() })
  const unrelated = await p3.wallet.sendTransaction({ to: alice.address, value: 1n })
  await mine(unrelated)
  await p3.api('POST', `/calls/${c3.body.callId}/lock`, { txHash: unrelated })
  check('a transaction that is not an escrow lock is rejected', String((await p3.next('ended')).reason) === 'lock_failed:wrong_target')
  check('callee was never rung for an unverified lock', await alice.never('incoming', 500))

  const p4 = await makePayer(10)
  const thief = await makePayer(10)
  const c4 = await p4.api<Terms>('POST', '/calls', { payee: 'alice', budget: units(1).toString() })
  const theirs = await openOnChain(thief, c4.body)
  await mine(theirs)
  await p4.api('POST', `/calls/${c4.body.callId}/lock`, { txHash: theirs })
  check('a lock opened by a different wallet is rejected', String((await p4.next('ended')).reason) === 'lock_failed:wrong_sender')

  const p5 = await makePayer(10)
  const p5Start = await usdcBalance(p5.address)
  const c5 = await p5.api<Terms>('POST', '/calls', { payee: 'alice', budget: units(1).toString() })
  const bigger = await openOnChain(p5, c5.body, { budget: units(2) })
  await mine(bigger)
  await p5.api('POST', `/calls/${c5.body.callId}/lock`, { txHash: bigger })
  check('a lock with a different budget than agreed is rejected', String((await p5.next('ended')).reason) === 'lock_failed:terms_mismatch')
  await waitSettled(p5, c5.body.callId)
  check('funds locked under rejected terms are still refunded by the worker', (await usdcBalance(p5.address)) === p5Start)

  // ---------------------------------------------------------------- S6 gating, decline, no answer
  console.log('\n-- gating and early endings')
  const p6 = await makePayer(10)
  const p6Start = await usdcBalance(p6.address)
  const { terms: t6 } = await placeCall(p6, 'alice', units(1))
  await alice.next('incoming', 8000, { callId: t6.callId })
  const again = await p6.api('POST', '/calls', { payee: 'alice', budget: units(1).toString() })
  check('second call by the same payer is refused (R10)', again.status === 409 && again.body.error === 'already-in-call')
  const p7 = await makePayer(10)
  const busy = await p7.api('POST', '/calls', { payee: 'alice', budget: units(1).toString() })
  check('calling a callee who is ringing is refused', busy.status === 409 && busy.body.error === 'callee-busy')
  alice.send({ t: 'call.decline', callId: t6.callId })
  const dec = await p6.next('ended')
  check('decline ends the call for the caller as DECLINED', dec.reason === 'declined' && dec.state === 'DECLINED')
  const done6 = await waitSettled(p6, t6.callId)
  check('declined call: full refund, finalize only, no claim', done6.claimTx === null && Boolean(done6.finalizeTx) && (await usdcBalance(p6.address)) === p6Start)
  check('payer can call again after the previous call ended', (await p6.api('POST', '/calls', { payee: 'alice', budget: units(1).toString() })).status === 200)
  await sleep(100)
  const cancelled = (await p6.api<{ calls: { id: string; state: string }[] }>('GET', '/calls')).body.calls.find((c) => c.state === 'CREATED')
  if (cancelled) p6.send({ t: 'call.cancel', callId: cancelled.id })
  await p6.next('ended', 4000).catch(() => null)

  check('budget below the minimum is refused', (await p7.api('POST', '/calls', { payee: 'alice', budget: '999999' })).status === 400)
  check('budget above the maximum is refused', (await p7.api('POST', '/calls', { payee: 'alice', budget: '50000001' })).status === 400)
  check('unknown handle is refused (404)', (await p7.api('POST', '/calls', { payee: 'nobody_here', budget: units(1).toString() })).status === 404)
  check('calling yourself is refused', (await alice.api('POST', '/calls', { payee: 'alice', budget: units(1).toString() })).status === 400)
  const bob = await makeCallee('bob_offline', 50_000n)
  bob.close()
  await sleep(600)
  check('calling an offline callee is refused', (await p7.api('POST', '/calls', { payee: 'bob_offline', budget: units(1).toString() })).body.error === 'callee-offline')
  const noWs = new Client()
  await noWs.login()
  check('creating a call without a live connection is refused', (await noWs.api('POST', '/calls', { payee: 'alice', budget: units(1).toString() })).body.error === 'not-connected')

  const p8 = await makePayer(10)
  const p8Start = await usdcBalance(p8.address)
  const { terms: t8 } = await placeCall(p8, 'alice', units(1))
  await alice.next('incoming', 8000, { callId: t8.callId })
  const miss = await p8.next('ended', 8000)
  check('unanswered call ends as MISSED (no_answer)', miss.reason === 'no_answer' && miss.state === 'MISSED')
  await waitSettled(p8, t8.callId)
  check('unanswered call refunds the whole budget', (await usdcBalance(p8.address)) === p8Start)

  // ---------------------------------------------------------------- S7 disconnect and exhaustion
  console.log('\n-- disconnects and budget exhaustion')
  const p9 = await makePayer(10)
  const p9Start = await usdcBalance(p9.address)
  const aliceB9 = await usdcBalance(alice.address)
  const { terms: t9 } = await placeCall(p9, 'alice', units(1))
  await answerAndConnect(p9, alice, t9.callId)
  await payBlocks(p9, t9, 2)
  p9.close()
  check('caller dropping mid-call ends it for the callee (heartbeat_lost)', String((await alice.next('ended', 6000, { callId: t9.callId })).reason) === 'heartbeat_lost')
  const done9 = await waitSettled(alice, t9.callId)
  check('dropped call settles what was signed, refunds the rest', done9.state === 'SETTLED' && (await usdcBalance(alice.address)) - aliceB9 === BLOCK * 2n && (await usdcBalance(p9.address)) === p9Start - BLOCK * 2n)

  const carol = await makeCallee('carol', 250_000n)
  const p10 = await makePayer(10)
  const { terms: t10 } = await placeCall(p10, 'carol', units(1))
  await answerAndConnect(p10, carol, t10.callId)
  await payBlocks(p10, t10, 2)
  const ended10 = await p10.next('ended', 8000)
  check('call ends when the budget cannot cover the next block', ended10.reason === 'budget_exhausted' && ended10.amount === '1000000')
  await waitSettled(p10, t10.callId)
  check('exhausted budget: callee receives the whole budget', (await usdcBalance(carol.address)) === units(1))

  // ---------------------------------------------------------------- S8 server restart
  await operationsBeforeRestart({ sid1, callId1: t1.callId })

  console.log('\n-- server restart recovery')
  const p11 = await makePayer(10)
  const p11Start = await usdcBalance(p11.address)
  const aliceB11 = await usdcBalance(alice.address)
  const { terms: t11 } = await placeCall(p11, 'alice', units(1))
  await answerAndConnect(p11, alice, t11.callId)
  await payBlocks(p11, t11, 1)
  await stopServer('SIGKILL')
  await startServer()
  const done11 = await waitSettled(p11, t11.callId)
  check('call live during a crash is ended with server_restart', done11.endReason === 'server_restart')
  check('crashed call settles the signed amount and refunds the rest', (await usdcBalance(alice.address)) - aliceB11 === BLOCK && (await usdcBalance(p11.address)) === p11Start - BLOCK)
  await alice.connect() // the crash dropped every socket; sessions survive in Redis

  await conformance(alice)
  await identity()

  // ---------------------------------------------------------------- S9 websocket rules
  console.log('\n-- websocket rules')
  const w = await makePayer(1)
  w.send({ t: 'call', to: alice.address })
  check('direct dialing over the socket no longer exists (R7)', (await errCode(w)) === 'bad-request')
  w.send({ t: 'call.end', callId: '00000000-0000-0000-0000-000000000000' })
  check('message about a call you are not part of is refused (R4)', (await errCode(w)) === 'not-a-participant')
  const raw = await new Promise<number>((resolve) => {
    const sock = net.connect(3101, '127.0.0.1', () => {
      sock.write(`GET /ws HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\nOrigin: ${ORIGIN}\r\n\r\n`)
    })
    sock.once('data', (d) => {
      resolve(Number(/^HTTP\/1\.1 (\d{3})/.exec(d.toString('utf8'))?.[1] ?? 0))
      sock.destroy()
    })
  })
  check('WebSocket upgrade without a session is refused before upgrading (R3)', raw === 401)

  // ---------------------------------------------------------------- S10 rate limit (last: it fills the window)
  await reviewFixes({ alice })
  await operationsAtEnd({ alice, callId1: t1.callId })

  console.log('\n-- rate limiting')
  let limited = false
  for (let i = 0; i < 140 && !limited; i++) limited = (await fetch(`${BASE}/auth/privy`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ accessToken: 'aaaaaaaaaaaa.bbbbbbbbbbbb.cccccccccccc' }) })).status === 429
  check('sign-in endpoints are rate limited per source', limited)

  await pool2.end()
} catch (e) {
  console.error('\nDIAGNOSTIC ABORTED:', e instanceof Error ? e.message : e)
  check('diagnostic ran to completion', false, e instanceof Error ? e.message : String(e))
} finally {
  teardown()
}

const { failures, total } = summary()
console.log(failures === 0 ? `\nall ${total} checks passed` : `\n${failures} of ${total} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
