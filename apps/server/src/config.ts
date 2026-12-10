/** Server configuration. Everything comes from the environment; no secrets live in code. */
import { isAddress } from 'viem'

const isProd = process.env.NODE_ENV === 'production'

function parseOrigins(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => new URL(s).origin)
}

function optionalAddress(name: string): `0x${string}` | undefined {
  const v = process.env[name]
  return v && isAddress(v) ? (v.toLowerCase() as `0x${string}`) : undefined
}

function required(name: string): string {
  const v = process.env[name]
  if (!v) throw new Error(`Missing required environment variable ${name}`)
  return v
}

function edgeOrigins(): Map<string, string> {
  const out = new Map<string, string>()
  for (const origin of parseOrigins(process.env.APP_ORIGINS)) {
    const m = /^https:\/\/([a-z0-9]+)\.preview\.studio\.arc\.io$/.exec(origin)
    if (m) out.set(`5173-${m[1]}.e2b.app`, origin)
  }
  for (const pair of (process.env.APP_EDGE_HOSTS ?? '').split(',')) {
    const [host, origin] = pair.split('=').map((x) => x?.trim())
    if (host && origin) out.set(host, origin)
  }
  return out
}

export const config = {
  port: Number(process.env.SERVER_PORT ?? 3001),
  isProd,
  /** Origins allowed to call the API and open the WebSocket (R3). */
  allowedOrigins: new Set([
    ...parseOrigins(process.env.APP_ORIGINS),
    ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
    ...(process.env.VERCEL_PROJECT_PRODUCTION_URL ? [`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`] : []),
    ...(process.env.VERCEL ? ['https://usenomino.vercel.app', 'https://nomino-testnet.vercel.app'] : []),
    ...(isProd ? [] : ['http://localhost:5173', 'http://127.0.0.1:5173']),
  ]),
  /**
   * Some edges (the Arc Studio preview) forward requests to the server under their own host name and drop
   * Origin and Referer. This maps that forwarded host to the site origin the user actually sees.
   * Derived for Arc Studio previews (id.preview.studio.arc.io is served as 5173-id.e2b.app) and extended
   * with APP_EDGE_HOSTS="edgeHost=https://site.example,..."; the mapped origin must itself be allowed.
   */
  edgeOrigins: edgeOrigins(),
  /** __Host- prefix: the browser only accepts it with Secure, Path=/ and no Domain (spec 8.3). */
  cookieName: '__Host-sid',
  /** Sessions expire after this long without use (idle) and this long after sign-in (absolute). [T] */
  sessionIdleSeconds: Number(process.env.SESSION_IDLE_SECONDS ?? 30 * 60),
  sessionAbsoluteSeconds: Number(process.env.SESSION_ABSOLUTE_SECONDS ?? 12 * 60 * 60),
  nonceTtlSeconds: 5 * 60,

  databaseUrl: () => required('DATABASE_URL'),
  redisUrl: () => required('REDIS_URL'),

  /** Escrow address: one VITE_ key shared by the web app and the server. */
  escrowAddress: optionalAddress('VITE_CALL_ESCROW_ADDRESS'),
  /** Public address of the platform settler wallet (the key lives only in the worker). */
  settlerAddress: optionalAddress('SETTLER_ADDRESS'),
  /**
   * Privy sign-in. The app id is public; the secret is used only by the server. The base URLs can point
   * at a local stand-in for the diagnostics, and are ignored in production.
   */
  privy: {
    appId: process.env.VITE_PRIVY_APP_ID?.trim() || undefined,
    appSecret: process.env.PRIVY_APP_SECRET?.trim() || undefined,
    authBase: (!isProd && process.env.PRIVY_AUTH_BASE?.trim()) || 'https://auth.privy.io',
    apiBase: (!isProd && process.env.PRIVY_API_BASE?.trim()) || 'https://api.privy.io',
  },
  stunUrls: (
    process.env.VITE_STUN_URLS ??
    'stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302,stun:stun.cloudflare.com:3478'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  // --- Billing and call timing. All [T]: starting values to be tuned by measurement. ---
  /** Block length. A call that ends mid-block pays for the full block. */
  tickSeconds: Number(process.env.TICK_SECONDS ?? 5),
  ringTimeoutMs: Number(process.env.RING_TIMEOUT_MS ?? 30_000),
  /** Both sides must report media_connected within this long after the callee accepts. */
  connectTimeoutMs: Number(process.env.CONNECT_TIMEOUT_MS ?? 20_000),
  /** DEADLINE: the caller must return the requested voucher within this long of the tick. */
  paymentTimeoutMs: Number(process.env.PAYMENT_TIMEOUT_MS ?? 2_000),
  /** MISSED_LIMIT: this many consecutive missed deadlines end the call (payment_missed). */
  missedLimit: Number(process.env.MISSED_LIMIT ?? 2),
  /** A call still waiting for its lock transaction after this long is dropped. */
  lockTimeoutMs: Number(process.env.LOCK_TIMEOUT_MS ?? 5 * 60_000),
  /** Added to the computed expiry so a call can run to its budget even when the wallet is slow (spec step 2): covers the lock timeout plus a minute. */
  expirySafetyMarginSeconds: Math.ceil(Number(process.env.LOCK_TIMEOUT_MS ?? 5 * 60_000) / 1000) + 60,
  /** Headroom under the contract's MAX_DURATION so clock skew cannot make openSession revert. */
  expiryCapHeadroomSeconds: 120,
  /** Server pings every 5 s; no pong within 15 s closes the socket (spec 8.4). */
  heartbeatMs: Number(process.env.HEARTBEAT_MS ?? 5_000),
  heartbeatTimeoutMs: Number(process.env.HEARTBEAT_TIMEOUT_MS ?? 15_000),
  maxMessageBytes: 4 * 1024,
  maxMessagesPerSecond: 40,
  /** A socket whose unsent output exceeds this is closed (backpressure). */
  maxBufferedBytes: 64 * 1024,
  maxSocketsPerUser: 8,
  maxPendingSignalMessages: 512,
  maxPendingPerSocket: 32,
  maxPushSubscriptions: 5,
  /** ICE messages one participant may send per call. */
  maxIcePerCall: 100,
  /** The call needs a budget covering at least this many blocks at call start. */
  minBudgetBlocks: 2,
  /** Short-lived TURN credentials (coturn REST secret). Without them only STUN is offered. */
  turnUrls: (process.env.TURN_URLS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  turnSecret: process.env.TURN_SECRET,
  turnTtlSeconds: 10 * 60,

  // --- Operations (spec 8.7 to 8.11). All [T]. ---
  pgPoolMax: Number(process.env.PG_POOL_MAX ?? 10),
  /** Loopback ports for the metrics endpoints of the server and the worker. */
  metricsPort: Number(process.env.METRICS_PORT ?? 9101),
  workerMetricsPort: Number(process.env.WORKER_METRICS_PORT ?? 9102),
  /** Per-account limits per minute on the endpoints an attacker would hammer (spec 8.10). */
  rateLimits: {
    authPerIp: Number(process.env.RL_AUTH_PER_IP ?? 120),
    callsPerUser: Number(process.env.RL_CALLS_PER_USER ?? 10),
    ringsPerPair: Number(process.env.RL_RINGS_PER_PAIR ?? 4),
    ringsPerCallee: Number(process.env.RL_RINGS_PER_CALLEE ?? 20),
    windowSeconds: 60,
  },
  /** More voucher rejections than this inside one minute raises an alert. */
  rejectionAlertPerMinute: Number(process.env.REJECTION_ALERT_PER_MINUTE ?? 20),
  settle: {
    /** Retry delay doubles from 5 s up to this cap. */
    backoffBaseMs: Number(process.env.SETTLE_BACKOFF_BASE_MS ?? 5_000),
    backoffMaxMs: Number(process.env.SETTLE_BACKOFF_MAX_MS ?? 5 * 60_000),
    attempts: 200,
    /** Failed attempts before a settlement failure is escalated as an alert. */
    alertAfterAttempts: Number(process.env.SETTLE_ALERT_AFTER ?? 3),
    /** Gas limit = estimate + this percentage. */
    gasMarginPercent: 20n,
  },
  /** Alert when the settler holds less than this many 6-decimal USDC units (0.1 USDC). */
  settlerLowBalanceUnits: BigInt(process.env.SETTLER_LOW_BALANCE_UNITS ?? 100_000),
  /** Alert when a session is this close to expiry + GRACE while still unsettled. */
  reclaimWarningSeconds: Number(process.env.RECLAIM_WARNING_SECONDS ?? 15 * 60),
  indexer: {
    pollMs: Number(process.env.INDEXER_POLL_MS ?? 3_000),
    batchBlocks: 2_000n,
    /** Without a stored cursor and without a known deployment block, look back this far. */
    lookbackBlocks: 5_000n,
    deployBlock: process.env.ESCROW_DEPLOY_BLOCK ? BigInt(process.env.ESCROW_DEPLOY_BLOCK) : undefined,
    lagAlertBlocks: BigInt(process.env.INDEXER_LAG_ALERT_BLOCKS ?? 200),
  },
  /** How often the worker checks balance, queue depth and sessions near expiry + GRACE. */
  opsIntervalMs: Number(process.env.OPS_INTERVAL_MS ?? 30_000),
  /** How often the worker re-queues stopped calls that have no live settlement job. */
  sweepIntervalMs: Number(process.env.SWEEP_INTERVAL_MS ?? 60_000),
  reconcileIntervalMs: Number(process.env.RECONCILE_INTERVAL_MS ?? 5 * 60_000),
} as const

/** Arc Testnet only (R23). Anything else is rejected. */
export { ARC_TESTNET_CHAIN_ID } from '../../../packages/shared/src/voucher.ts'
