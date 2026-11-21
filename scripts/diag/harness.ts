/**
 * Diagnostics harness: a throwaway Arc-compatible chain (local node, chain id 5042002),
 * the real escrow contract, an isolated database and Redis index, and the real server and
 * worker processes. Nothing here touches Arc Testnet or any shared state. Throwaway keys only.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { createWriteStream, readFileSync } from 'node:fs'
import net from 'node:net'
import pg from 'pg'
import { Redis } from 'ioredis'
import WebSocket from 'ws'
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  http,
  type Abi,
  type Address,
  type Hex,
} from 'viem'
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts'
import { arcTestnet } from 'viem/chains'
import { createServer as createHttpServer, type Server as HttpServer } from 'node:http'
import { SignJWT, exportSPKI, generateKeyPair, type CryptoKey } from 'jose'

export const USDC: Address = '0x3600000000000000000000000000000000000000'
export const ANVIL_PORT = 8546
export const SERVER_PORT = 3101
export const BASE = `http://127.0.0.1:${SERVER_PORT}`
export const ORIGIN = 'http://localhost:5173'
export const RPC = `http://127.0.0.1:${ANVIL_PORT}`

const sh = (label: string) => createWriteStream(`/tmp/diag-${label}.log`)


// ---------------------------------------------------------------- a stand-in for Privy
// The server asks Privy for two things: the key that verifies access tokens, and which wallets a user
// holds. This local copy answers both, and mints tokens the way Privy does, so sign-in can be tested
// end to end without a real account. The real Privy is never contacted.
export const PRIVY_PORT = 3199
export const PRIVY_APP_ID = 'diag-app'
export const PRIVY_SECRET = 'diag-secret'

export type WalletKind = 'embedded' | 'external' | 'smart'
interface FakeWallet { address: string; kind: WalletKind }

let privyKeys: { privateKey: CryptoKey; pem: string } | null = null
let privyHttp: HttpServer | null = null

export const privy = {
  wallets: new Map<string, FakeWallet[]>(),
  /** When true the wallet lookup answers 500, as if Privy were down. */
  down: false,
  requests: { config: 0, users: 0, unauthorised: 0 },
  setWallets(did: string, list: FakeWallet[]) {
    this.wallets.set(did, list)
  },
  async start() {
    privyKeys = await makePrivyKeys()
    privyHttp = createHttpServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://x')
      const send = (code: number, body: unknown) => {
        res.writeHead(code, { 'content-type': 'application/json' })
        res.end(JSON.stringify(body))
      }
      if (url.pathname === `/api/v1/apps/${PRIVY_APP_ID}`) {
        this.requests.config++
        return send(200, { id: PRIVY_APP_ID, verification_key: privyKeys!.pem })
      }
      const m = /^\/v1\/users\/(.+)$/.exec(url.pathname)
      if (m) {
        this.requests.users++
        const expected = `Basic ${Buffer.from(`${PRIVY_APP_ID}:${PRIVY_SECRET}`).toString('base64')}`
        if (req.headers.authorization !== expected || req.headers['privy-app-id'] !== PRIVY_APP_ID) {
          this.requests.unauthorised++
          return send(401, { error: 'unauthorised' })
        }
        if (this.down) return send(500, { error: 'down' })
        const did = decodeURIComponent(m[1])
        const list = this.wallets.get(did)
        if (!list) return send(404, { error: 'not found' })
        const accounts = list.map((w) =>
          w.kind === 'embedded'
            ? { type: 'wallet', address: w.address, chain_type: 'ethereum', wallet_client_type: 'privy', connector_type: 'embedded' }
            : w.kind === 'external'
              ? { type: 'wallet', address: w.address, chain_type: 'ethereum', wallet_client_type: 'metamask', connector_type: 'injected' }
              : { type: 'smart_wallet', address: w.address, smart_wallet_type: 'safe' },
        )
        return send(200, { id: did, linked_accounts: [{ type: 'google_oauth', email: 'diag@example.test' }, ...accounts] })
      }
      send(404, { error: 'not found' })
    })
    await new Promise<void>((resolve) => privyHttp!.listen(PRIVY_PORT, '127.0.0.1', resolve))
  },
  async stop() {
    await new Promise<void>((resolve) => (privyHttp ? privyHttp.close(() => resolve()) : resolve()))
    privyHttp = null
  },
  /** An access token as Privy issues it (ES256, issuer privy.io, audience the app id), with one thing optionally wrong. */
  async mint(
    did: string,
    o: { aud?: string; iss?: string; expiresIn?: string; otherKey?: boolean; hs256?: boolean; sub?: string | null } = {},
  ): Promise<string> {
    const jwt = new SignJWT({ sid: 'diag-session' })
      .setIssuedAt()
      .setIssuer(o.iss ?? 'privy.io')
      .setAudience(o.aud ?? PRIVY_APP_ID)
      .setExpirationTime(o.expiresIn ?? '1h')
    if (o.sub !== null) jwt.setSubject(o.sub ?? did)
    if (o.hs256) {
      // The classic key-confusion attack: sign with the public key text as an HMAC secret.
      return jwt.setProtectedHeader({ alg: 'HS256' }).sign(new TextEncoder().encode(privyKeys!.pem))
    }
    const key = o.otherKey ? (await generateKeyPair('ES256')).privateKey : privyKeys!.privateKey
    return jwt.setProtectedHeader({ alg: 'ES256' }).sign(key)
  },
}

async function makePrivyKeys() {
  const { privateKey, publicKey } = await generateKeyPair('ES256', { extractable: true })
  return { privateKey, pem: await exportSPKI(publicKey) }
}

export const pub = createPublicClient({ chain: arcTestnet, transport: http(RPC) })
export const test = createTestClient({ chain: arcTestnet, mode: 'anvil', transport: http(RPC) })

export const settlerKey = generatePrivateKey()
export const settler = privateKeyToAccount(settlerKey)

const artifact = (path: string) =>
  JSON.parse(readFileSync(`contracts/out/${path}`, 'utf8')) as { abi: Abi; bytecode: { object: Hex } }
const escrowArtifact = artifact('CallEscrow.sol/CallEscrow.json')
const mockArtifact = artifact('MockERC20.sol/MockERC20.json')
export const escrowAbi = escrowArtifact.abi
export const mockAbi = mockArtifact.abi

export const walletFor = (account: PrivateKeyAccount) =>
  createWalletClient({ account, chain: arcTestnet, transport: http(RPC) })

export const procs: Record<string, ChildProcess> = {}
export let escrow: Address = '0x0000000000000000000000000000000000000000'
let dbUrl = ''
let redisUrl = ''

export async function waitFor<T>(fn: () => Promise<T | null | undefined | false>, ms = 15000, label = 'condition'): Promise<T> {
  const t0 = Date.now()
  for (;;) {
    const v = await fn().catch(() => null)
    if (v) return v
    if (Date.now() - t0 > ms) throw new Error(`timeout waiting for ${label}`)
    await new Promise((r) => setTimeout(r, 150))
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function fund(account: Address, usdc: bigint) {
  await test.setBalance({ address: account, value: 10n ** 21n })
  const h = await deployer.writeContract({ address: USDC, abi: mockAbi, functionName: 'mint', args: [account, usdc] })
  await pub.waitForTransactionReceipt({ hash: h })
}

export const deployerAccount = privateKeyToAccount(generatePrivateKey())
const deployer = walletFor(deployerAccount)

export async function usdcBalance(a: Address): Promise<bigint> {
  return (await pub.readContract({ address: USDC, abi: mockAbi, functionName: 'balanceOf', args: [a] })) as bigint
}

export async function onchainSession(id: Hex) {
  const r = (await pub.readContract({ address: escrow, abi: escrowAbi, functionName: 'sessions', args: [id] })) as readonly [Address, Address, bigint, bigint, bigint, boolean]
  return { payer: r[0], payee: r[1], budget: r[2], claimed: r[3], expiry: r[4], closed: r[5] }
}

function portOpen(port: number): Promise<boolean> {
  return new Promise((res) => {
    const s = net.connect(port, '127.0.0.1')
    s.once('connect', () => (s.destroy(), res(true)))
    s.once('error', () => res(false))
  })
}

export function serverEnv(extra: Record<string, string> = {}) {
  return {
    ...process.env,
    SERVER_PORT: String(SERVER_PORT),
    DATABASE_URL: dbUrl,
    REDIS_URL: redisUrl,
    CHAIN_RPC_URL: RPC,
    VITE_CALL_ESCROW_ADDRESS: escrow,
    SETTLER_ADDRESS: settler.address.toLowerCase(),
    SETTLER_PRIVATE_KEY: settlerKey,
    TICK_SECONDS: process.env.DIAG_TICK_SECONDS ?? '2',
    PAYMENT_TIMEOUT_MS: process.env.DIAG_PAYMENT_TIMEOUT_MS ?? '1500',
    RING_TIMEOUT_MS: '3000',
    CONNECT_TIMEOUT_MS: '3000',
    LOCK_TIMEOUT_MS: '4000',
    HEARTBEAT_MS: '500',
    HEARTBEAT_TIMEOUT_MS: '2500',
    TURN_URLS: 'turns:turn.diag.test:5349?transport=tcp',
    TURN_SECRET: 'diag-turn-secret',
    METRICS_PORT: '9201',
    WORKER_METRICS_PORT: '9202',
    RL_RINGS_PER_CALLEE: '500',
    ESCROW_DEPLOY_BLOCK: '',
    PRIVY_AUTH_BASE: `http://127.0.0.1:${PRIVY_PORT}`,
    PRIVY_API_BASE: `http://127.0.0.1:${PRIVY_PORT}`,
    VITE_PRIVY_APP_ID: PRIVY_APP_ID,
    PRIVY_APP_SECRET: PRIVY_SECRET,
    APP_EDGE_HOSTS: `edge-diag.example=${ORIGIN}`,
    INDEXER_POLL_MS: '500',
    OPS_INTERVAL_MS: '1000',
    SWEEP_INTERVAL_MS: '1000',
    RECONCILE_INTERVAL_MS: '3000',
    SETTLE_BACKOFF_BASE_MS: '500',
    SETTLE_BACKOFF_MAX_MS: '2000',
    SETTLE_ALERT_AFTER: '2',
    ...extra,
  } as NodeJS.ProcessEnv
}

export async function startServer(extra: Record<string, string> = {}) {
  const p = spawn('node', ['--import', './scripts/register-alias.ts', '--env-file=.env', 'apps/server/src/index.ts'], { env: serverEnv(extra) })
  p.stdout?.pipe(sh('server')); p.stderr?.pipe(sh('server-err'))
  procs.server = p
  await waitFor(async () => (await fetch(`${BASE}/healthz`)).ok, 20000, 'server health')
}

export async function stopServer(signal: NodeJS.Signals = 'SIGTERM') {
  const p = procs.server
  if (!p) return
  p.kill(signal)
  await new Promise((r) => p.once('exit', r))
}

export async function startWorker() {
  const p = spawn('node', ['--import', './scripts/register-alias.ts', '--env-file=.env', 'apps/worker/src/index.ts'], { env: serverEnv() })
  p.stdout?.pipe(sh('worker')); p.stderr?.pipe(sh('worker-err'))
  procs.worker = p
  await sleep(1500)
}

/** Mock token copied to the fixed USDC address (its decimals are baked into the code). */
export async function etchUsdc(decimals: number) {
  const tmp = await deployer.deployContract({ abi: mockAbi, bytecode: mockArtifact.bytecode.object, args: [decimals] })
  const tmpAddr = (await pub.waitForTransactionReceipt({ hash: tmp })).contractAddress!
  await test.setCode({ address: USDC, bytecode: (await pub.getCode({ address: tmpAddr }))! })
}

export async function deployEscrow(): Promise<Address> {
  const e = await deployer.deployContract({ abi: escrowAbi, bytecode: escrowArtifact.bytecode.object })
  return (await pub.waitForTransactionReceipt({ hash: e })).contractAddress!
}

/** Throwaway local chain with the mock USDC at the fixed address and the real escrow deployed. */
export async function setupChain() {
  if (await portOpen(ANVIL_PORT)) throw new Error(`port ${ANVIL_PORT} already in use`)
  procs.anvil = spawn('anvil', ['--chain-id', '5042002', '--port', String(ANVIL_PORT), '--silent'])
  await waitFor(async () => (await pub.getChainId()) === 5042002, 15000, 'local chain')

  await test.setBalance({ address: deployerAccount.address, value: 10n ** 21n })
  await test.setBalance({ address: settler.address, value: 10n ** 21n })
  await etchUsdc(6)
  escrow = await deployEscrow()

}

export async function setup() {
  await setupChain()
  // Isolated Postgres database and Redis index.
  const base = new URL(process.env.DATABASE_URL!)
  base.pathname = '/calls_diag'
  dbUrl = base.toString()
  const admin = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await admin.connect()
  await admin.query('drop database if exists calls_diag with (force)')
  await admin.query('create database calls_diag')
  await admin.end()
  const r = new URL(process.env.REDIS_URL!)
  r.pathname = '/1'
  redisUrl = r.toString()
  const redis = new Redis(redisUrl)
  await redis.flushdb()
  redis.disconnect()

  await privy.start()
  await startServer()
  await startWorker()
}

export function teardown() {
  for (const p of Object.values(procs)) p.kill('SIGKILL')
  void privy.stop()
}

export function db() {
  return new pg.Pool({ connectionString: dbUrl, max: 2 })
}
export function kv() {
  return new Redis(redisUrl)
}

// ---------------------------------------------------------------- clients

const STOPPED = ['ENDING', 'DECLINED', 'MISSED', 'CANCELLED', 'FAILED', 'EXPIRED']

/**
 * Message types the tests wait for. Besides real protocol types, a few names stand for a
 * call.state shape: ended (any stopping state), accepted (CONNECTING), active (first ACTIVE),
 * voucher_ok (ACTIVE after a stored voucher); incoming = call.ring; voucher_request = tick.
 */
function isType(m: Record<string, unknown>, t: string): boolean {
  switch (t) {
    case 'ended':
      return m.t === 'call.state' && STOPPED.includes(String(m.state))
    case 'accepted':
      return m.t === 'call.state' && m.state === 'CONNECTING'
    case 'active':
      return m.t === 'call.state' && m.state === 'ACTIVE' && m.blocksPaid === 0
    case 'voucher_ok':
      return m.t === 'call.state' && m.state === 'ACTIVE' && Number(m.blocksPaid) >= 1
    case 'incoming':
      return m.t === 'call.ring'
    case 'voucher_request':
      return m.t === 'tick'
    default:
      return m.t === t
  }
}

export class Client {
  /** Every client created in this run, so the log scan knows which secrets must never appear. */
  static all: Client[] = []
  constructor() {
    Client.all.push(this)
  }

  key = generatePrivateKey()
  account = privateKeyToAccount(this.key)
  wallet = walletFor(this.account)
  cookie = ''
  /** Behave like a browser behind an edge that drops Origin and Referer and forwards its own host. */
  edge = false
  /** Every simulated user comes from their own address, as real users do, so the per-source limits do not pool them. */
  private ip = `10.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}`
  private get who(): Record<string, string> {
    return this.edge
      ? { 'sec-fetch-site': 'same-origin', 'x-forwarded-host': 'edge-diag.example', 'x-forwarded-proto': 'http', 'x-forwarded-for': this.ip }
      : { origin: ORIGIN, 'x-forwarded-for': this.ip }
  }
  ws?: WebSocket
  inbox: Record<string, unknown>[] = []
  private waiters: { match: (m: Record<string, unknown>) => boolean; resolve: (m: Record<string, unknown>) => void }[] = []

  get address(): Address {
    return this.account.address.toLowerCase() as Address
  }

  /** The user's Privy id. */
  did = `did:privy:diag${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`

  /**
   * Sign in the way the web app does: Privy has issued an access token, the server turns it into a session.
   * By default the user already has one embedded wallet (their key); `noWallet` signs in before the wallet step.
   */
  async login(opts: { noWallet?: boolean } = {}): Promise<Response> {
    if (!opts.noWallet) privy.setWallets(this.did, [{ address: this.account.address, kind: 'embedded' }])
    const accessToken = await privy.mint(this.did)
    const res = await fetch(`${BASE}/auth/privy`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...this.who, ...(this.cookie ? { cookie: this.cookie } : {}) },
      body: JSON.stringify({ accessToken }),
    })
    const issued = res.headers.get('set-cookie')?.split(';')[0]
    if (issued) this.cookie = issued
    return res
  }

  async api<T = Record<string, unknown>>(method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: { cookie: this.cookie, ...this.who, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    return { status: res.status, body: (await res.json().catch(() => ({}))) as T }
  }

  async connect(opts: { autoPong?: boolean } = {}): Promise<void> {
    // Behind the edge the handshake carries neither Origin nor fetch metadata: a one-time ticket proves the page.
    const ticket = this.edge ? ((await this.api<{ ticket: string }>('POST', '/ws-ticket')).body.ticket) : undefined
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(
        `${BASE.replace('http', 'ws')}/ws`,
        ticket ? [`ticket.${ticket}`] : [],
        { headers: this.edge ? { cookie: this.cookie } : { cookie: this.cookie, ...this.who }, autoPong: opts.autoPong ?? true },
      )
      this.ws = ws
      ws.on('message', (d) => {
        const m = JSON.parse((d as Buffer).toString('utf8')) as Record<string, unknown>
        const i = this.waiters.findIndex((w) => w.match(m))
        if (i >= 0) this.waiters.splice(i, 1)[0].resolve(m)
        else this.inbox.push(m)
      })
      ws.on('open', () => resolve())
      ws.on('error', reject)
    })
  }

  send(msg: Record<string, unknown>) {
    this.ws?.send(JSON.stringify(msg))
  }

  /** Next message of type `t` (optionally matching extra fields). Earlier ones are kept for later waits. */
  next(t: string, ms = 8000, where: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const match = (m: Record<string, unknown>) => isType(m, t) && Object.entries(where).every(([k, v]) => m[k] === v)
    const hit = this.inbox.findIndex(match)
    if (hit >= 0) return Promise.resolve(this.inbox.splice(hit, 1)[0])
    return new Promise((resolve, reject) => {
      const waiter = {
        match,
        resolve: (m: Record<string, unknown>) => {
          clearTimeout(timer)
          resolve(m)
        },
      }
      const timer = setTimeout(() => {
        // A timed-out waiter must not stay registered, or it would swallow a later message.
        this.waiters = this.waiters.filter((w) => w !== waiter)
        reject(new Error(`timeout waiting for ${t}`))
      }, ms)
      this.waiters.push(waiter)
    })
  }

  /** True when no message of type `t` arrives within `ms`. */
  async never(t: string, ms: number): Promise<boolean> {
    try {
      await this.next(t, ms)
      return false
    } catch {
      return true
    }
  }

  close() {
    this.ws?.terminate()
  }
}

export async function stopWorker() {
  const p = procs.worker
  if (!p) return
  p.kill('SIGTERM')
  await new Promise((r) => p.once('exit', r))
}

/** Everything a process wrote to stdout and stderr in this run. */
export function readLog(label: 'server' | 'worker'): string {
  const read = (f: string) => {
    try {
      return readFileSync(f, 'utf8')
    } catch {
      return ''
    }
  }
  return read(`/tmp/diag-${label}.log`) + '\n' + read(`/tmp/diag-${label}-err.log`)
}

/** Sum of a Prometheus series (all label sets whose text contains `labelPart`). */
export async function metric(port: number, name: string, labelPart = ''): Promise<number> {
  const text = await (await fetch(`http://127.0.0.1:${port}/metrics`)).text()
  let sum = 0
  for (const line of text.split('\n')) {
    if (!line.startsWith(name) || line.startsWith('#')) continue
    const rest = line.slice(name.length)
    if (!(rest.startsWith('{') || rest.startsWith(' '))) continue
    if (labelPart && !line.includes(labelPart)) continue
    sum += Number(line.slice(line.lastIndexOf(' ') + 1))
  }
  return sum
}
