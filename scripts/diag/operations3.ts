/**
 * Diagnostic 1, part C: the defects found by the code review, each reproduced and checked to be
 * fixed: a lock that lands after its call was settled, a callee in another call, a rate changed
 * under the payer, sign-out closing the socket, per-client rate limits behind the proxy, a socket
 * reset during the upgrade, and the settlement sweep.
 */
import { createHash } from 'node:crypto'
import net from 'node:net'
import { WebSocket } from 'ws'
import { BASE, Client, ORIGIN, db, kv, privy, readLog, sleep, usdcBalance, waitFor } from './harness.ts'
import { check, makePayer, mine, openOnChain, placeCall, units, waitSettled, type Terms } from './flows.ts'

export async function reviewFixes(ctx: { alice: Client }) {
  const { alice } = ctx
  const pool = db()
  const k = kv()

  console.log('\n-- hardening found by code review')

  // An edge that drops the Origin header: the browser-set Sec-Fetch-Site still proves a same-origin request.
  const post = async (headers: Record<string, string>) =>
    (
      await fetch(`${BASE}/auth/privy`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify({ accessToken: await privy.mint(`did:privy:edge${Math.random().toString(36).slice(2, 12)}`) }),
      })
    ).status
  check('no Origin, same-origin fetch metadata and an allowed Referer: accepted',
    (await post({ 'sec-fetch-site': 'same-origin', referer: `${ORIGIN}/` })) === 200)
  check('no Origin, same-origin fetch metadata and a foreign Referer: refused',
    (await post({ 'sec-fetch-site': 'same-origin', referer: 'https://evil.example/' })) === 403)
  check('no Origin and cross-site fetch metadata: refused',
    (await post({ 'sec-fetch-site': 'cross-site', referer: `${ORIGIN}/` })) === 403)
  check('no Origin and no fetch metadata (a script or an old client): refused', (await post({})) === 403)
  check('no Origin, same-origin metadata, allowed forwarded host: accepted',
    (await post({ 'sec-fetch-site': 'same-origin', 'x-forwarded-host': 'localhost:5173', 'x-forwarded-proto': 'http' })) === 200)
  check('no Origin, same-origin metadata, foreign forwarded host: refused',
    (await post({ 'sec-fetch-site': 'same-origin', 'x-forwarded-host': 'evil.example' })) === 403)
  // The Arc Studio preview edge: no Origin, no Referer, its own forwarded host, which maps to the site origin.
  const viaEdge = new Client()
  viaEdge.edge = true
  const edgeLogin = await viaEdge.login()
  check('sign-in works through an edge that drops Origin and forwards its own host', edgeLogin.status === 200)
  check('an API call and the WebSocket also work through that edge', (await viaEdge.api('GET', '/me')).status === 200 && (await viaEdge.connect().then(() => true, () => false)))
  viaEdge.ws?.terminate()
  // The WebSocket handshake behind that edge has no Origin at all: only the one-time ticket proves the page.
  const handshake = (protocols: string[], headers: Record<string, string>) =>
    new Promise<string>((resolve) => {
      const ws = new WebSocket(`${BASE.replace('http', 'ws')}/ws`, protocols, { headers })
      ws.once('open', () => { ws.terminate(); resolve('open') })
      ws.once('unexpected-response', (_req, res) => resolve(String(res.statusCode)))
      ws.once('error', () => resolve('error'))
    })
  const ticketFor = async (c: Client) => (await c.api<{ ticket: string }>('POST', '/ws-ticket')).body.ticket
  const holder = new Client()
  holder.edge = true
  await holder.login()
  const t1 = await ticketFor(holder)
  check('a handshake without Origin and without a ticket is refused', (await handshake([], { cookie: holder.cookie })) === '403')
  check('a handshake without Origin but with a fresh ticket is accepted', (await handshake([`ticket.${t1}`], { cookie: holder.cookie })) === 'open')
  check('a ticket works only once', (await handshake([`ticket.${t1}`], { cookie: holder.cookie })) === '403')
  const stranger = new Client()
  stranger.edge = true
  await stranger.login()
  const t2 = await ticketFor(stranger)
  check("someone else's ticket cannot be used with this session", (await handshake([`ticket.${t2}`], { cookie: holder.cookie })) === '403')
  const t3 = await ticketFor(holder)
  check('a ticket plus a foreign Origin is refused', (await handshake([`ticket.${t3}`], { cookie: holder.cookie, origin: 'https://evil.example' })) === '403')
  const t4 = await ticketFor(holder)
  await k.del(`wsticket:${createHash('sha256').update(t4).digest('hex')}`)
  check('an expired or removed ticket is refused', (await handshake([`ticket.${t4}`], { cookie: holder.cookie })) === '403')
  check('a made-up ticket is refused', (await handshake([`ticket.${'0'.repeat(32)}`], { cookie: holder.cookie })) === '403')
  check('a ticket cannot be requested without a session', (await fetch(`${BASE}/ws-ticket`, { method: 'POST', headers: { origin: ORIGIN } })).status === 401)
  const edgeForeign = new Client()
  edgeForeign.edge = true
  check('a forwarded host that maps to no allowed site is refused', (await post({ 'sec-fetch-site': 'same-origin', 'x-forwarded-host': 'unknown-edge.example', 'x-forwarded-proto': 'https' })) === 403)
  // A throwaway wallet: a second socket for alice would replace her real one.
  const probe = await makePayer(7)
  const upgrades = async (headers: Record<string, string>) =>
    new Promise<boolean>((resolve) => {
      const ws = new WebSocket(`${BASE.replace('http', 'ws')}/ws`, { headers: { cookie: probe.cookie, ...headers } })
      ws.once('open', () => { ws.terminate(); resolve(true) })
      ws.once('error', () => resolve(false))
      ws.once('unexpected-response', () => resolve(false))
    })
  check('the WebSocket upgrade also accepts a same-origin request without Origin', await upgrades({ 'sec-fetch-site': 'same-origin', referer: `${ORIGIN}/` }))
  check('the WebSocket upgrade refuses a cross-site request without Origin', !(await upgrades({ 'sec-fetch-site': 'cross-site', referer: `${ORIGIN}/` })))

  // A lock that lands after the call was cancelled and settled as "nothing to move".
  const late = await makePayer(5)
  const lateStart = await usdcBalance(late.address)
  const created = await late.api<Terms>('POST', '/calls', { payee: 'alice', budget: units(1).toString(), ratePerSecond: '50000' })
  check('a call can be created when the payer sends the rate they were shown', created.status === 200)
  const lateTerms = created.body
  late.send({ t: 'call.cancel', callId: lateTerms.callId })
  await late.next('ended', 5000, { callId: lateTerms.callId })
  const first = await waitSettled(late, lateTerms.callId)
  check('a cancelled call whose lock never arrived settles with nothing to move', first.finalizeTx === null)
  await mine(await openOnChain(late, lateTerms)) // the slow wallet finally sends the lock
  const refunded = await waitFor(async () => {
    const r = await late.api<{ state: string; finalizeTx: string | null }>('GET', `/calls/${lateTerms.callId}`)
    return r.body.state === 'SETTLED' && r.body.finalizeTx ? r.body : null
  }, 30000, 'the late lock to be refunded')
  check('a lock that lands after settlement is found by the indexer and refunded in full', Boolean(refunded.finalizeTx) && (await usdcBalance(late.address)) === lateStart)
  const lateEvents = (await pool.query<{ type: string }>('select type from call_events where call_id = $1', [lateTerms.callId])).rows.map((r) => r.type)
  check('the reopening is recorded in the call log and raised as an alert', lateEvents.includes('reopened') && lateEvents.includes('chain.SessionOpened') && readLog('worker').includes('late_lock_refunding'))

  // Rate changed under the payer.
  const rated = await makePayer(1)
  const stale = await rated.api('POST', '/calls', { payee: 'alice', budget: units(1).toString(), ratePerSecond: '1' })
  check('a call is refused when the rate changed since the payer saw it', stale.status === 409 && (stale.body as { error?: string }).error === 'rate-changed')

  // A callee that has a call of their own cannot also place one (and the other way round is refused at ring time).
  const caller = await makePayer(5)
  const { terms } = await placeCall(caller, 'alice', units(1))
  await alice.next('incoming', 8000, { callId: terms.callId })
  const second = await alice.api('POST', '/calls', { payee: 'dave_pricey', budget: units(3).toString() })
  check('a callee who is being rung cannot place a call of their own', second.status === 409 && (second.body as { error?: string }).error === 'already-in-call', `${second.status} ${JSON.stringify(second.body)}`)
  caller.send({ t: 'call.cancel', callId: terms.callId })
  await caller.next('ended', 5000, { callId: terms.callId })
  await waitSettled(caller, terms.callId)

  // Sign-out closes the open socket.
  const lg = new Client()
  await lg.login()
  await lg.connect()
  const closed = new Promise<number>((res) => lg.ws!.once('close', (code) => res(code)))
  await lg.api('POST', '/auth/logout')
  const code = await Promise.race([closed, sleep(4000).then(() => -1)])
  check('signing out closes the open WebSocket', code === 4401, String(code))

  // Rate limits count each client behind the proxy separately.
  const nonce = (ip: string) =>
    fetch(`${BASE}/auth/privy`, {
      method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json', 'x-forwarded-for': ip },
      body: JSON.stringify({ accessToken: 'aaaaaaaaaaaa.bbbbbbbbbbbb.cccccccccccc' }),
    }).then((r) => r.status)
  let limited = 0
  for (let i = 0; i < 130; i++) if ((await nonce('203.0.113.7')) === 429) limited++
  const other = await nonce('203.0.113.8')
  const spoof = await nonce('198.51.100.1, 203.0.113.9') // the proxy appended the real client last
  check('one noisy client is limited without locking out others behind the same proxy', limited > 0 && other !== 429 && spoof !== 429)

  // A socket reset in the middle of the upgrade must not take the server down.
  const raw = net.connect(Number(new URL(BASE).port), '127.0.0.1')
  await new Promise<void>((res) => raw.once('connect', () => res()))
  raw.write(`GET // HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\nOrigin: ${ORIGIN}\r\n\r\n`)
  raw.destroy()
  const half = net.connect(Number(new URL(BASE).port), '127.0.0.1')
  await new Promise<void>((res) => half.once('connect', () => res()))
  half.write(`GET /ws HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\nOrigin: ${ORIGIN}\r\nCookie: __Host-sid=${'a'.repeat(64)}\r\n\r\n`)
  half.destroy()
  await sleep(500)
  check('a reset or malformed socket during the upgrade does not crash the server', (await fetch(`${BASE}/healthz`)).ok)

  // The sweep re-queues a stopped call that has no settlement job.
  const users = (await pool.query<{ id: string }>('select id from users order by created_at limit 2')).rows
  const orphan = (
    await pool.query<{ id: string }>(
      `insert into calls (id, payer_id, payee_id, rate_per_second, budget, chain_expiry, state, end_reason, salt)
       values (gen_random_uuid(), $1, $2, 50000, 1000000, 4102444800, 'ENDING', 'diag_orphan', decode(repeat('11', 32), 'hex')) returning id`,
      [users[0].id, users[1].id],
    )
  ).rows[0].id
  const swept = await waitFor(async () => {
    const r = await pool.query<{ state: string }>('select state from calls where id = $1', [orphan])
    return r.rows[0]?.state === 'SETTLED' ? true : null
  }, 20000, 'the sweep to settle the orphaned call').catch(() => false)
  check('a stopped call that never got a settlement job is picked up by the worker sweep', swept === true)
  void k
}
