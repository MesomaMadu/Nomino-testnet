/**
 * Diagnostic 1, part D: usernames and wallets with Privy sign-in. Runs inside scripts/diagnostics.ts against
 * the same server, with the local stand-in for Privy (scripts/diag/harness.ts).
 */
import { WebSocket } from 'ws'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { BASE, Client, ORIGIN, privy, sleep } from './harness.ts'
import { check } from './flows.ts'

const newWallet = () => privateKeyToAccount(generatePrivateKey()).address

/** What the server answers to a WebSocket handshake with this cookie (no ticket, same-origin Origin). */
const upgradeStatus = (cookie: string) =>
  new Promise<string>((resolve) => {
    const ws = new WebSocket(`${BASE.replace('http', 'ws')}/ws`, { headers: { cookie, origin: ORIGIN } })
    ws.once('open', () => {
      ws.terminate()
      resolve('open')
    })
    ws.once('unexpected-response', (_req, res) => resolve(String(res.statusCode)))
    ws.once('error', () => resolve('error'))
  })

export async function identity() {
  console.log('\n-- usernames (Privy sign-in)')
  const u = new Client()
  await u.login({ noWallet: true })

  const claim = (c: Client, username: string) => c.api<{ error?: string; user?: { handle: string | null } }>('PUT', '/me/username', { username })
  // Each claim attempt that reaches the rules counts against a per-account limit, so groups use their own accounts.
  const fresh = async () => {
    const c = new Client()
    await c.login({ noWallet: true })
    return c
  }
  const rejectedBy = (c: Client) => async (name: string, status: number, error?: string) => {
    const r = await claim(c, name)
    return r.status === status && (error === undefined || r.body.error === error)
  }
  const rejected = rejectedBy(u)
  const forRules = rejectedBy(await fresh())
  const forReserved = rejectedBy(await fresh())
  const forPrefixes = rejectedBy(await fresh())
  check('too short, too long, spaces and symbols are refused by the schema', (await Promise.all(['ab', 'a'.repeat(21), 'has space', 'dash-name', 'dot.name'].map((n) => rejected(n, 400)))).every(Boolean))
  check('look-alike letters from other scripts are refused (Cyrillic a, accents)', (await Promise.all(['\u0430dmin', 'caf\u00e9_bar', '\uff41\uff42\uff43'].map((n) => rejected(n, 400)))).every(Boolean))
  check('leading, trailing or doubled underscores, all digits and 0x names are refused', (await Promise.all([['_hidden', 'invalid-username'], ['ends_', 'invalid-username'], ['dou__ble', 'invalid-username'], ['12345', 'invalid-username'], ['0xabc123', 'invalid-username']].map(([n, e]) => forRules(n, 400, e)))).every(Boolean))
  check('reserved names are refused, in any letter case', (await Promise.all([['admin', 'reserved-username'], ['Support', 'reserved-username'], ['PRIVY', 'reserved-username'], ['usdc', 'reserved-username']].map(([n, e]) => forReserved(n, 400, e)))).every(Boolean))
  check('names that start like staff or the platform are reserved', (await Promise.all([['support_desk', 'reserved-username'], ['admin_bob', 'reserved-username'], ['circle_pay', 'reserved-username'], ['arc_team', 'reserved-username']].map(([n, e]) => forPrefixes(n, 400, e)))).every(Boolean))

  const free = await u.api<{ available: boolean; reason?: string }>('GET', '/usernames/free_name_1')
  const reserved = await u.api<{ available: boolean; reason?: string }>('GET', '/usernames/admin')
  check('the availability check reports free and reserved names', free.body.available === true && reserved.body.available === false && reserved.body.reason === 'reserved-username')
  check('the availability check needs a session', (await fetch(`${BASE}/usernames/free_name_1`)).status === 401)

  const won = await claim(u, 'Free_Name_1')
  check('a username is stored in lowercase', won.status === 200 && won.body.user?.handle === 'free_name_1')
  check('a username cannot be changed once chosen (409)', (await claim(u, 'another_name')).status === 409)
  const rival = new Client()
  await rival.login({ noWallet: true })
  const taken = await claim(rival, 'FREE_NAME_1')
  check('the same name in another letter case is taken (409)', taken.status === 409 && taken.body.error === 'username-taken')
  const seen = await rival.api<{ available: boolean; reason?: string }>('GET', '/usernames/FREE_name_1')
  check('the availability check sees a taken name', seen.body.available === false && seen.body.reason === 'username-taken')

  const racers = await Promise.all(
    Array.from({ length: 8 }, async () => {
      const c = new Client()
      await c.login({ noWallet: true })
      return c
    }),
  )
  const results = await Promise.all(racers.map((c) => claim(c, 'race_name_x')))
  const winners = results.filter((r) => r.status === 200).length
  check('eight people claiming one name at the same moment: exactly one wins', winners === 1 && results.filter((r) => r.status === 409).length === 7, `winners ${winners}`)

  const hammer = new Client()
  await hammer.login({ noWallet: true })
  let limited = 0
  for (let i = 0; i < 14; i++) if ((await claim(hammer, `adminx${i}`)).status === 429) limited++
  check('username claims are rate limited per account (429)', limited > 0)

  console.log('\n-- wallets (Privy sign-in)')
  const w = new Client()
  await w.login({ noWallet: true })
  const before = await w.api<{ user: { address: string | null } }>('GET', '/me')
  check('a user without a wallet can sign in, and has no address yet', before.status === 200 && before.body.user.address === null)
  check('calling is refused until there is a wallet (409)', (await w.api('POST', '/calls', { payee: 'alice', budget: '1000000' })).body.error === 'wallet-required')
  check('a one-time socket ticket is refused until there is a wallet (409)', (await w.api('POST', '/ws-ticket')).status === 409)
  check('the live connection is refused until there is a wallet (409)', (await upgradeStatus(w.cookie)) === '409')

  const stranger = newWallet()
  check('linking a wallet Privy does not list for this user is refused (403)', (await w.api('PUT', '/me/wallet', { address: stranger })).body.error === 'wallet-not-yours')

  const external = newWallet()
  const smart = newWallet()
  privy.setWallets(w.did, [
    { address: external, kind: 'external' },
    { address: smart, kind: 'smart' },
  ])
  check('an external wallet cannot be the payer wallet (403)', (await w.api('PUT', '/me/wallet', { address: external })).body.error === 'wallet-not-yours')
  check('a smart wallet cannot be the payer wallet in version 1 (403)', (await w.api('PUT', '/me/wallet', { address: smart })).body.error === 'wallet-not-yours')

  const mine = privateKeyToAccount(generatePrivateKey()).address // checksummed on purpose
  privy.setWallets(w.did, [{ address: mine, kind: 'embedded' }])
  const linked = await w.api<{ user: { address: string } }>('PUT', '/me/wallet', { address: mine })
  check('an embedded wallet Privy lists for this user links, stored in lowercase', linked.status === 200 && linked.body.user.address === mine.toLowerCase())
  check('the session knows the wallet at once: a socket ticket now works', (await w.api('POST', '/ws-ticket')).status === 200)
  check('linking the same wallet again is accepted', (await w.api('PUT', '/me/wallet', { address: mine })).status === 200)
  const second = newWallet()
  privy.setWallets(w.did, [
    { address: mine, kind: 'embedded' },
    { address: second, kind: 'embedded' },
  ])
  check('a second, different wallet is refused: the wallet cannot change (409)', (await w.api('PUT', '/me/wallet', { address: second })).body.error === 'wallet-already-set')

  const thief = new Client()
  await thief.login({ noWallet: true })
  privy.setWallets(thief.did, [{ address: mine, kind: 'embedded' }]) // the stand-in claims the same address for another account
  check('a wallet already linked to another account is refused (409)', (await thief.api('PUT', '/me/wallet', { address: mine })).body.error === 'wallet-in-use')
  const elsewhere = new Client()
  await elsewhere.login({ noWallet: true })
  check("someone else's wallet cannot be linked by naming its address (403)", (await elsewhere.api('PUT', '/me/wallet', { address: mine })).body.error === 'wallet-not-yours')

  const e1 = newWallet()
  const e2 = newWallet()
  const two = new Client()
  privy.setWallets(two.did, [
    { address: e1, kind: 'embedded' },
    { address: e2, kind: 'embedded' },
  ])
  const twoLogin = await two.login({ noWallet: true })
  const twoMe = await two.api<{ user: { address: string | null } }>('GET', '/me')
  check('with two wallets at sign-in nothing is linked on its own', twoLogin.status === 200 && twoMe.body.user.address === null)
  check('the user can then choose one of them', (await two.api('PUT', '/me/wallet', { address: e2 })).status === 200)

  const flaky = new Client()
  privy.down = true
  const flakyLogin = await flaky.login()
  const flakyMe = await flaky.api<{ user: { address: string | null } }>('GET', '/me')
  check('sign-in still works while the wallet lookup is down; the wallet is linked later', flakyLogin.status === 200 && flakyMe.body.user.address === null)
  check('linking says "unavailable" (502) while Privy is down', (await flaky.api('PUT', '/me/wallet', { address: flaky.account.address })).status === 502)
  privy.down = false
  check('and works again once Privy is back', (await flaky.api('PUT', '/me/wallet', { address: flaky.account.address })).status === 200)

  await sleep(100)
  check('every request to Privy carried the correct app id and secret', privy.requests.users > 0 && privy.requests.unauthorised === 0)
}
