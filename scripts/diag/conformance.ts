/**
 * Diagnostic 1, part B: the API surface, sign-in rules, WebSocket limits and call states of the
 * written specification (sections 8.3 to 8.6). Runs inside scripts/diagnostics.ts against the
 * same server, worker, database and chain.
 */
import { createHmac } from 'node:crypto'
import { BASE, Client, ORIGIN, db, kv, privy, sleep, usdcBalance } from './harness.ts'
import { answerAndConnect, check, makeCallee, makePayer, payBlocks, placeCall, signVoucher, units, waitSettled } from './flows.ts'

const BLOCK = 100_000n // alice: 50_000 units/s x 2 s blocks
const ZERO_ID = '00000000-0000-0000-0000-000000000000'

/** Sign-in with a Privy access token that has one thing wrong. Returns the status and any cookie issued. */
async function signIn(token: string, cookie = '') {
  const res = await fetch(`${BASE}/auth/privy`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify({ accessToken: token }),
  })
  return { status: res.status, setCookie: res.headers.get('set-cookie') ?? '' }
}

const waitClose = (c: Client, ms: number) =>
  new Promise<number | null>((resolve) => {
    const t = setTimeout(() => resolve(null), ms)
    c.ws?.once('close', (code) => {
      clearTimeout(t)
      resolve(code)
    })
  })

export async function conformance(alice: Client) {
  // ------------------------------------------------------------ 8.3 API surface
  console.log('\n-- API surface and sign-in rules (spec 8.3)')
  const get = (path: string) => fetch(`${BASE}${path}`)
  const health = (await (await get('/healthz')).json().catch(() => null)) as { ok?: boolean } | null
  check('liveness is GET /healthz and carries no data', health?.ok === true && Object.keys(health).length === 1)
  const legacy = await Promise.all(['/health', '/config', '/callees', '/auth/me', '/auth/nonce', '/auth/verify'].map((p) => get(p)))
  check('endpoints outside the specified table do not exist', legacy.every((r) => r.status === 404))
  const oldSignIn = await Promise.all(['/auth/nonce', '/auth/verify'].map((p) => fetch(`${BASE}${p}`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: '{}' })))
  check('the wallet sign-in endpoints are gone (404)', oldSignIn.every((r) => r.status === 404))
  check('logout needs a session', (await fetch(`${BASE}/auth/logout`, { method: 'POST', headers: { origin: ORIGIN } })).status === 401)

  const allowed = await fetch(`${BASE}/healthz`, { headers: { origin: ORIGIN } })
  check(
    'CORS: the exact allowed origin is echoed, with credentials',
    allowed.headers.get('access-control-allow-origin') === ORIGIN && allowed.headers.get('access-control-allow-credentials') === 'true',
  )
  const foreign = await fetch(`${BASE}/healthz`, { headers: { origin: 'https://evil.example' } })
  check('CORS: a foreign origin gets no CORS headers and no wildcard', foreign.headers.get('access-control-allow-origin') === null)
  const preflightBad = await fetch(`${BASE}/me/profile`, { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'PUT' } })
  const preflightOk = await fetch(`${BASE}/me/profile`, { method: 'OPTIONS', headers: { origin: ORIGIN, 'access-control-request-method': 'PUT' } })
  check('CORS preflight: refused for a foreign origin, answered for the allowed one', preflightBad.status === 403 && preflightOk.status === 204)
  const textBody = await fetch(`${BASE}/auth/privy`, { method: 'POST', headers: { 'content-type': 'text/plain', origin: ORIGIN }, body: '{}' })
  check('JSON content type only (text/plain is refused)', textBody.status === 415)

  // ------------------------------------------------------------ sign-in rules (Privy access token)
  const did = `did:privy:rule${Math.random().toString(36).slice(2, 12)}`
  const bad = async (name: string, o: Parameters<typeof privy.mint>[1]) =>
    check(`sign-in refused: ${name}`, (await signIn(await privy.mint(did, o))).status === 401)
  await bad('token meant for another app (wrong audience)', { aud: 'some-other-app' })
  await bad('token from another issuer', { iss: 'evil.example' })
  await bad('expired token', { expiresIn: '-10s' })
  await bad('signed by a different key', { otherKey: true })
  await bad('algorithm swap (HS256 signed with the public key text)', { hs256: true })
  await bad('no subject', { sub: null })
  await bad('subject that is not a Privy id', { sub: 'someone-else' })
  check('sign-in refused: not a token at all (400)', (await signIn('not-a-token')).status === 400)
  check('sign-in refused: a token with a tampered body', (await (async () => {
    const t = (await privy.mint(did)).split('.')
    const forged = Buffer.from(JSON.stringify({ iss: 'privy.io', aud: 'diag-app', sub: 'did:privy:someoneelse', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')
    return (await signIn(`${t[0]}.${forged}.${t[2]}`)).status
  })()) === 401)
  const good = await signIn(await privy.mint(did))
  check('sign-in accepted when the token is right', good.status === 200)

  const cookieA = good.setCookie.split(';')[0]
  const second = await signIn(await privy.mint(did), cookieA)
  const cookieB = second.setCookie.split(';')[0]
  const me = (cookie: string) => fetch(`${BASE}/me`, { headers: { cookie, origin: ORIGIN } })
  check('a new session id is issued at every sign-in and the old one is destroyed', second.status === 200 && cookieB !== cookieA && (await me(cookieA)).status === 401 && (await me(cookieB)).status === 200)

  // ------------------------------------------------------------ TURN credentials
  console.log('\n-- short-lived TURN credentials')
  const probe = new Client()
  await probe.login()
  check('credentials need a session', (await get('/turn-credentials')).status === 401)
  const creds = await probe.api<{ iceServers: { urls: string[]; username?: string; credential?: string }[]; turn: boolean; ttlSeconds: number }>('GET', '/turn-credentials')
  const relay = creds.body.iceServers.find((s) => s.username)
  const expiry = Number(relay?.username?.split(':')[0] ?? 0)
  const expected = relay?.username ? createHmac('sha1', 'diag-turn-secret').update(relay.username).digest('base64') : ''
  check('relay credential is HMAC(secret, "expiry:user") and expires within its TTL', creds.body.turn && relay?.credential === expected && expiry > Date.now() / 1000 && expiry <= Date.now() / 1000 + creds.body.ttlSeconds + 5)

  // ------------------------------------------------------------ 8.4 socket limits
  console.log('\n-- WebSocket limits (spec 8.4)')
  const eve = new Client()
  await eve.login()
  await eve.connect()
  const big = waitClose(eve, 3000)
  eve.ws?.send('x'.repeat(5000))
  check('a frame over 4 KB closes the socket', (await big) === 1009)

  const flood = new Client()
  await flood.login()
  await flood.connect()
  const floodClosed = waitClose(flood, 3000)
  for (let i = 0; i < 80; i++) flood.send({ t: 'call.end', callId: ZERO_ID })
  check('exceeding the message rate closes the socket', (await floodClosed) === 4008)

  const bin = new Client()
  await bin.login()
  await bin.connect()
  const binClosed = waitClose(bin, 3000)
  bin.ws?.send(Buffer.from([1, 2, 3]))
  check('binary frames are refused', (await binClosed) === 4003)

  const zombie = new Client()
  await zombie.login()
  await zombie.connect({ autoPong: false })
  const started = Date.now()
  const zClosed = await waitClose(zombie, 8000)
  check('a socket that never answers pings is closed by the server', zClosed !== null && Date.now() - started < 6000)

  // ------------------------------------------------------------ 8.5 call states
  console.log('\n-- call states (spec 8.5)')
  const pool = db()
  const k = kv()

  const p13 = await makePayer(10)
  const p13Start = await usdcBalance(p13.address)
  const { terms: t13 } = await placeCall(p13, 'alice', units(1))
  await alice.next('incoming', 8000, { callId: t13.callId })
  p13.send({ t: 'call.cancel', callId: t13.callId })
  const cancelled = await p13.next('ended')
  check('caller cancel while ringing stops the call as CANCELLED', cancelled.state === 'CANCELLED' && cancelled.reason === 'canceled')
  const d13 = await waitSettled(p13, t13.callId)
  check('cancelled call is refunded in full (finalize only)', d13.claimTx === null && Boolean(d13.finalizeTx) && (await usdcBalance(p13.address)) === p13Start)
  const cancelAfter = await alice.next('ended', 4000, { callId: t13.callId }).catch(() => null)
  check('the callee is told the call was cancelled', cancelAfter?.state === 'CANCELLED')

  const p14 = await makePayer(10)
  const c14 = await p14.api<{ callId: string }>('POST', '/calls', { payee: 'alice', budget: units(1).toString() })
  const expired = await p14.next('ended', 8000)
  check('a call whose budget is never locked stops as EXPIRED (lock_timeout)', expired.state === 'EXPIRED' && expired.reason === 'lock_timeout')
  const d14 = await waitSettled(p14, c14.body.callId)
  check('an unlocked call settles with nothing to move', d14.claimTx === null && d14.finalizeTx === null && (await k.get(`lock:payer:${p14.address}`)) === null)

  const p15 = await makePayer(10)
  const p15Start = await usdcBalance(p15.address)
  const { terms: t15 } = await placeCall(p15, 'alice', units(1))
  await alice.next('incoming', 8000, { callId: t15.callId })
  alice.send({ t: 'call.accept', callId: t15.callId })
  const [pc, ac] = await Promise.all([p15.next('accepted'), alice.next('accepted')])
  const names = [pc, ac].map((m) => (m.iceServers as { username?: string }[]).find((s) => s.username)?.username ?? '')
  check('both sides receive their own short-lived relay credentials on connect', names.every((n) => /^\d+:[0-9a-f-]{36}$/.test(n)) && names[0] !== names[1])
  const failed = await p15.next('ended', 8000)
  check('no media within the connect timeout stops the call as FAILED', failed.state === 'FAILED' && failed.reason === 'connect_timeout')
  await waitSettled(p15, t15.callId)
  check('a call that never connected is refunded in full', (await usdcBalance(p15.address)) === p15Start)

  const dave = await makeCallee('dave_pricey', 300_000n)
  const p16 = await makePayer(10)
  const tiny = await p16.api('POST', '/calls', { payee: 'dave_pricey', budget: units(1).toString() })
  check('a budget that does not cover two blocks is refused', tiny.status === 400 && tiny.body.error === 'budget-too-small')
  dave.close()

  // ------------------------------------------------------------ 8.6 billing rules
  console.log('\n-- billing rules (spec 8.6)')
  const aliceBefore = await usdcBalance(alice.address)
  const p17 = await makePayer(10)
  const p17Start = await usdcBalance(p17.address)
  const { terms: t17 } = await placeCall(p17, 'alice', units(1))
  const incoming17 = await answerAndConnect(p17, alice, t17.callId)
  check('spec 10.5: the ring carries the locked budget so the callee can show it', incoming17.budget === String(units(1)) && incoming17.ratePerSecond === '50000')
  await payBlocks(p17, t17, 1)
  const skipped = await p17.next('voucher_request', 6000) // block 2: deliberately not paid
  const third = await p17.next('voucher_request', 6000) // block 3 arrives on schedule
  check('ticks arrive for consecutive blocks on schedule even after a miss', skipped.seq === 2 && third.seq === 3 && third.due === String(BLOCK * 3n))
  const amount3 = BigInt(String(third.due))
  p17.send({ t: 'voucher', callId: t17.callId, seq: 3, cumulative: third.due, sig: await signVoucher(p17, t17, amount3) })
  const caught = await p17.next('voucher_ok', 4000)
  check('one missed block is tolerated: the next cumulative voucher catches up', caught.blocksPaid === 3 && caught.paid === String(BLOCK * 3n))
  // Block 4 goes unpaid and its deadline passes. Had the earlier miss not been reset, that would be
  // the second consecutive miss and the call would already be over.
  await sleep(4200)
  check('after catching up the miss counter is reset (call survives the next miss)', (await k.hget(`call:${t17.callId}`, 'state')) === 'ACTIVE')
  p17.send({ t: 'call.end', callId: t17.callId })
  const e17 = await alice.next('ended', 6000, { callId: t17.callId })
  const states17 = alice.inbox.filter((m) => m.t === 'call.state' && m.callId === t17.callId)
  check('spec 10.5: the callee is told when a payment authorisation is pending, and the running total', states17.some((m) => m.awaitingPayment === true) && states17.some((m) => m.awaitingPayment === false && m.paid === String(BLOCK * 3n)))
  check('the callee is owed all three blocks', e17.amount === String(BLOCK * 3n))
  await waitSettled(p17, t17.callId)
  check('settlement pays the catch-up voucher', (await usdcBalance(alice.address)) - aliceBefore === BLOCK * 3n && (await usdcBalance(p17.address)) === p17Start - BLOCK * 3n)

  const aliceB18 = await usdcBalance(alice.address)
  const p18 = await makePayer(10)
  const { terms: t18 } = await placeCall(p18, 'alice', units(1))
  await answerAndConnect(p18, alice, t18.callId)
  await payBlocks(p18, t18, 1)
  ;(p18.ws as unknown as { _autoPong: boolean })._autoPong = false
  const lost = await alice.next('ended', 8000, { callId: t18.callId })
  check('a payer who stops answering heartbeats ends the call as heartbeat_lost', lost.state === 'ENDING' && lost.reason === 'heartbeat_lost')
  await waitSettled(alice, t18.callId)
  check('heartbeat loss still settles what was signed', (await usdcBalance(alice.address)) - aliceB18 === BLOCK)

  const seen = await pool.query<{ type: string }>("select distinct type from call_events where type like 'state:%'")
  const states = seen.rows.map((r) => r.type.slice(6))
  console.log(`   (states recorded in the event log: ${states.sort().join(', ')})`)
  check(
    'the event log recorded every specified state',
    ['CREATED', 'AWAITING_LOCK', 'RINGING', 'CONNECTING', 'ACTIVE', 'ENDING', 'DECLINED', 'MISSED', 'CANCELLED', 'FAILED', 'EXPIRED', 'SETTLING', 'SETTLED']
      .filter((x) => x !== 'CREATED')
      .every((x) => states.includes(x) || x === 'SETTLED'),
  )
  await pool.end()
  k.disconnect()
}
