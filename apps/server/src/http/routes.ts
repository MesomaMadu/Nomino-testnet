import { createHash, randomBytes, randomUUID } from 'node:crypto'
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify'
import type { Hex } from 'viem'
import {
  MAX_BUDGET,
  MAX_DURATION_SECONDS,
  MIN_BUDGET,
  deriveSessionId,
} from '../../../../packages/shared/src/voucher.ts'
import { config, ARC_TESTNET_CHAIN_ID } from '../config.ts'
import { log } from '../log.ts'
import { ensureIdentity } from '../web/identity.ts'
import { createSession, destroySession, getSession, issueWsTicket, setSessionAddress, type Session } from '../auth/index.ts'
import { getPrivyWallets, privyConfigured, verifyPrivyToken } from '../auth/privy.ts'
import { calleeReady, escrowAddress } from '../chain/escrow.ts'
import { chainClient } from '../chain/client.ts'
import { db, kv, rateLimited } from '../db/index.ts'
import { createCall, getCall, listCallsForUser, type Call } from '../ledger/calls.ts'
import {
  attachWallet,
  claimUsername,
  getUserByHandle,
  getUserById,
  updateProfile,
  upsertPrivyUser,
  usernameProblem,
  usernameTaken,
} from '../ledger/users.ts'
import { busyCallee, callOf, peers } from '../signaling/rooms.ts'
import { closeSocketFor } from '../signaling/index.ts'
import { AlreadyInCall, cancelUnregistered, registerLive, submitLock } from '../signaling/calls.ts'
import { createCallBody, lockBody, nativeExchangeBody, nativeRefreshBody, privyBody, profileBody, usernameBody, walletBody } from './schemas.ts'

/**
 * HTTPS API (spec 8.3): Fastify, JSON-schema validation on every body with unknown fields
 * rejected (R17). TLS terminates at the platform proxy in front of this process (R1); every
 * response carries HSTS (R2). Sessions are opaque server-side ids in a __Host-sid cookie.
 */

export const HSTS = 'max-age=63072000; includeSubDomains'

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim()
  }
  return out
}

export function originOk(origin: string | undefined): origin is string {
  return origin !== undefined && config.allowedOrigins.has(origin)
}

type Headers = Record<string, string | string[] | undefined>
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/**
 * The origin a browser request came from. A present Origin header is used as is.
 * Some edges drop it, so a request that the browser itself marks `Sec-Fetch-Site: same-origin`
 * (a header page scripts cannot set or forge) falls back to its Referer, then to the forwarded host.
 * The result must still be on the allow-list, so a missing or foreign origin is refused.
 */
export function requestOrigin(h: Headers): string | undefined {
  const origin = first(h.origin)
  if (origin !== undefined) return origin
  if (first(h['sec-fetch-site']) !== 'same-origin') return undefined
  const referer = first(h.referer)
  if (referer) {
    try {
      return new URL(referer).origin
    } catch {
      return undefined
    }
  }
  const host = (first(h['x-forwarded-host']) ?? first(h.host))?.split(',')[0]?.trim()
  const mapped = host ? config.edgeOrigins.get(host) : undefined
  if (mapped) return mapped
  const proto = first(h['x-forwarded-proto']) ?? 'https'
  return host ? `${proto.split(',')[0].trim()}://${host.split(',')[0].trim()}` : undefined
}

declare module 'fastify' {
  interface FastifyRequest {
    session: Session | null
  }
}

const sid = (req: FastifyRequest) => parseCookies(req.headers.cookie)[config.cookieName]
/** __Host- cookies must be Secure, Path=/ and carry no Domain. SameSite=Strict is the first CSRF layer. */
const sessionCookie = (value: string, maxAgeSec: number) =>
  `${config.cookieName}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}`

const err = (reply: FastifyReply, status: number, code: string) => reply.code(status).send({ error: code })

const uuidParams = {
  type: 'object',
  additionalProperties: false,
  required: ['id'],
  properties: { id: { type: 'string', format: 'uuid' } },
} as const

/** Public view of a call for history screens. Duration comes from server timestamps only (R6). */
function callView(c: Call, viewerId: string) {
  const seconds =
    c.connectedAt && c.endedAt ? Math.max(0, Math.floor((c.endedAt.getTime() - c.connectedAt.getTime()) / 1000)) : 0
  return {
    id: c.id,
    role: c.payerId === viewerId ? 'payer' : 'payee',
    counterparty: c.payerId === viewerId ? (c.payeeHandle ?? c.payeeAddress) : (c.payerHandle ?? c.payerAddress),
    state: c.state,
    endReason: c.endReason,
    createdAt: c.createdAt.toISOString(),
    seconds,
    blocksPaid: c.blocksPaid,
    amount: c.highestCumulative.toString(),
    budget: c.budget.toString(),
    sessionId: deriveSessionId(c.payerAddress as Hex, c.salt),
    chainExpiry: Number(c.chainExpiry),
    lockTx: c.lockTx,
    claimTx: c.claimTx,
    finalizeTx: c.finalizeTx,
  }
}

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    // Behind the edge proxy on this host: trust its X-Forwarded-For so rate limits count real clients.
    trustProxy: process.env.VERCEL ? true : '127.0.0.1',
    bodyLimit: 4 * 1024,
    // Every request gets an id that appears in its log line and in the x-request-id header.
    genReqId: () => randomUUID(),
    requestIdHeader: false,
    // removeAdditional:false so unknown fields are REJECTED, not silently stripped (R17).
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false, allErrors: false } },
  })
  // JSON content type only: text/plain (a "simple" cross-site content type) is not accepted.
  app.removeContentTypeParser('text/plain')

  app.decorateRequest('session', null)

  // CORS: the exact web origins from the allow-list, never a wildcard; credentials only for those.
  app.addHook('onRequest', async (req, reply) => {
    const origin = req.headers.origin
    if (origin !== undefined && originOk(origin)) {
      void reply.header('access-control-allow-origin', origin)
      void reply.header('access-control-allow-credentials', 'true')
      void reply.header('vary', 'Origin')
    }
    if (req.method === 'OPTIONS') {
      if (!originOk(origin)) return err(reply, 403, 'bad-origin')
      void reply.header('access-control-allow-methods', 'GET, POST, PUT')
      void reply.header('access-control-allow-headers', 'content-type')
      void reply.header('access-control-max-age', '600')
      return reply.code(204).send()
    }
  })

  app.addHook('onSend', (_req, reply, payload, done) => {
    void reply.header('strict-transport-security', HSTS)
    void reply.header('cache-control', 'no-store')
    void reply.header('x-content-type-options', 'nosniff')
    void reply.header('content-security-policy', "default-src 'none'; frame-ancestors 'none'")
    void reply.header('referrer-policy', 'no-referrer')
    // Microphone only for the app's own origin; everything else the API never needs.
    void reply.header('permissions-policy', 'microphone=(self), camera=(), geolocation=()')
    void reply.header('x-request-id', _req.id)
    done(null, payload)
  })

  // One structured line per request: id, method, path (never the query string or cookies), outcome.
  app.addHook('onResponse', (req, reply, done) => {
    log.info('request', {
      reqId: req.id,
      method: req.method,
      path: req.url.split('?')[0],
      status: reply.statusCode,
      ms: Math.round(reply.elapsedTime),
    })
    done()
  })

  app.setErrorHandler((e, req, reply) => {
    const status = (e as { statusCode?: number }).statusCode ?? 500
    if (status >= 500) log.error('unhandled error', { reqId: req.id, error: e })
    void reply.code(status >= 400 && status < 500 ? status : 500).send({ error: status < 500 ? 'bad-request' : 'internal' })
  })
  app.setNotFoundHandler((_req, reply) => err(reply, 404, 'not-found'))

  // CSRF: every state-changing request must come from an allow-listed origin.
  app.addHook('preHandler', async (req, reply) => {
    if (req.method !== 'GET' && !originOk(requestOrigin(req.headers))) {
      // Origins are public values; logging which one was refused is how a wrong allow-list is found.
      log.warn('origin refused', { reqId: req.id, path: req.url.split('?')[0], origin: req.headers.origin ?? null, fetchSite: req.headers['sec-fetch-site'] ?? null, referer: req.headers.referer ? 'present' : null, host: req.headers.host ?? null, forwardedHost: req.headers['x-forwarded-host'] ?? null, forwardedProto: req.headers['x-forwarded-proto'] ?? null, headerNames: Object.keys(req.headers).filter((n) => !/cookie|authorization/i.test(n)).join(',') })
      return err(reply, 403, 'bad-origin')
    }
  })

  /** Requires a signed-in session and applies a per-user rate limit. */
  const authed = async (req: FastifyRequest, reply: FastifyReply) => {
    const session = await getSession(sid(req))
    if (!session) return err(reply, 401, 'unauthorized')
    if (await rateLimited('api', session.userId, 120, config.rateLimits.windowSeconds)) return err(reply, 429, 'rate-limited')
    req.session = session
  }
  /** Calling needs a wallet: sign-in alone is not enough. */
  const walletRequired = async (req: FastifyRequest, reply: FastifyReply) => {
    await authed(req, reply)
    if (reply.sent) return
    if (!req.session!.address) return err(reply, 409, 'wallet-required')
  }
  const authLimit = async (req: FastifyRequest, reply: FastifyReply) => {
    if (await rateLimited('auth', req.ip, config.rateLimits.authPerIp, config.rateLimits.windowSeconds)) return err(reply, 429, 'rate-limited')
  }

  const didOf = async (userId: string): Promise<string | null> => {
    const { rows } = await db().query<{ privy_did: string | null }>('select privy_did from users where id = $1', [userId])
    return rows[0]?.privy_did ?? null
  }

  app.get('/healthz', () => ({ ok: true }))

  // ---- auth ----
  // Sign-in with Google through Privy. The browser sends the access token Privy issued; the server checks
  // it, finds or creates the user, and issues its own session cookie. No wallet signature is involved.
  app.post('/auth/privy', { schema: { body: privyBody }, preHandler: authLimit }, async (req, reply) => {
    if (!privyConfigured()) return err(reply, 503, 'sign-in-unavailable')
    const { accessToken } = req.body as { accessToken: string }
    const verified = await verifyPrivyToken(accessToken)
    if (!verified) return err(reply, 401, 'invalid-token')
    const user = await upsertPrivyUser(verified.did)
    await ensureIdentity(user.id)
    let address = user.address
    const privyInfo = await getPrivyWallets(verified.did).catch((error: unknown) => {
      log.warn('privy user lookup failed at sign-in', { error })
      return null
    })
    if (privyInfo?.email) {
      await db().query('update users set email = $2 where id = $1', [user.id, privyInfo.email]).catch(() => undefined)
    }
    if (!address) {
      // A wallet that was created before the last visit finished linking: pick it up when it is unambiguous.
      if (privyInfo?.embedded.length === 1) {
        const linked = await attachWallet(user.id, privyInfo.embedded[0])
        if ('user' in linked) address = linked.user.address
      }
    }
    // A new session id on every sign-in; a pre-login id is never reused.
    await destroySession(sid(req))
    const value = await createSession(user.id, (address as `0x${string}` | null) ?? null)
    void reply.header('set-cookie', sessionCookie(value, config.sessionAbsoluteSeconds))
    return { ok: true }
  })

  const NATIVE_REFRESH_TTL_SECONDS = 90 * 24 * 60 * 60
  const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

  // One-time exchange code for native Android (Chrome Custom Tabs -> io.nomino.app://auth?code=...).
  app.post('/auth/native-code', { preHandler: authed }, async (req) => {
    const code = randomBytes(32).toString('base64url')
    const user = await getUserById(req.session!.userId)
    const payload = JSON.stringify({
      userId: req.session!.userId,
      address: (user?.address ?? req.session!.address ?? null) as string | null,
    })
    await kv().set(`native_code:${code}`, payload, 'EX', 120)
    return { code }
  })

  app.post('/auth/native-exchange', { schema: { body: nativeExchangeBody }, preHandler: authLimit }, async (req, reply) => {
    const { code } = req.body as { code: string }
    const raw = await kv().getdel(`native_code:${code}`)
    if (!raw) return err(reply, 401, 'invalid-code')
    let parsed: { userId: string; address: string | null }
    try {
      parsed = JSON.parse(raw) as { userId: string; address: string | null }
    } catch {
      return err(reply, 401, 'invalid-code')
    }
    const user = await getUserById(parsed.userId)
    if (!user) return err(reply, 401, 'invalid-code')
    await destroySession(sid(req))
    const value = await createSession(user.id, (user.address as `0x${string}` | null) ?? null)
    const refreshToken = randomBytes(36).toString('base64url')
    await kv().set(
      `native_rt:${hashToken(refreshToken)}`,
      JSON.stringify({ userId: user.id }),
      'EX',
      NATIVE_REFRESH_TTL_SECONDS,
    )
    void reply.header('set-cookie', sessionCookie(value, config.sessionAbsoluteSeconds))
    return { ok: true, refreshToken }
  })

  // Silent 90-day mobile device session restore so returning users never get dumped back to "Get started".
  app.post('/auth/native-refresh', { schema: { body: nativeRefreshBody }, preHandler: authLimit }, async (req, reply) => {
    const { refreshToken } = req.body as { refreshToken: string }
    const key = `native_rt:${hashToken(refreshToken)}`
    const raw = await kv().get(key)
    if (!raw) return err(reply, 401, 'invalid-refresh')
    let parsed: { userId: string }
    try {
      parsed = JSON.parse(raw) as { userId: string }
    } catch {
      return err(reply, 401, 'invalid-refresh')
    }
    const user = await getUserById(parsed.userId)
    if (!user) {
      await kv().del(key)
      return err(reply, 401, 'invalid-refresh')
    }
    await kv().pexpire(key, NATIVE_REFRESH_TTL_SECONDS * 1000)
    await destroySession(sid(req))
    const value = await createSession(user.id, (user.address as `0x${string}` | null) ?? null)
    void reply.header('set-cookie', sessionCookie(value, config.sessionAbsoluteSeconds))
    return { ok: true }
  })

  app.post('/auth/native-revoke', { schema: { body: nativeRefreshBody }, preHandler: authLimit }, async (req) => {
    const { refreshToken } = req.body as { refreshToken: string }
    await kv().del(`native_rt:${hashToken(refreshToken)}`)
    return { ok: true }
  })

  // A one-time proof that this page is ours, for the WebSocket handshake (see auth/index.ts).
  app.post('/ws-ticket', { preHandler: walletRequired }, async (req) => {
    return { ticket: await issueWsTicket(req.session!.address!) }
  })

  app.post('/auth/logout', { preHandler: authed }, async (req, reply) => {
    await destroySession(sid(req))
    if (req.session!.address) closeSocketFor(req.session!.address)
    void reply.header('set-cookie', sessionCookie('', 0))
    return { ok: true }
  })

  // ---- me and profile (callee onboarding, spec step 0) ----
  app.get('/me', { preHandler: authed }, async (req) => {
    const user = await getUserById(req.session!.userId)
    const ready = config.escrowAddress && config.settlerAddress && user!.address ? await calleeReady(user!.address, { maxAgeMs: 3_000 }).catch(() => null) : null
    return {
      user,
      settlerReady: ready,
      // What the web app needs to know about this deployment.
      platform: {
        chainId: ARC_TESTNET_CHAIN_ID,
        escrow: config.escrowAddress ?? null,
        settler: config.settlerAddress ?? null,
        blockSeconds: config.tickSeconds,
        ringTimeoutSeconds: config.ringTimeoutMs / 1000,
        minBudgetBlocks: config.minBudgetBlocks,
      },
    }
  })

  app.put('/me/profile', { schema: { body: profileBody }, preHandler: authed }, async (req, reply) => {
    const body = req.body as { ratePerSecond?: string | null; available?: boolean }
    const me = (await getUserById(req.session!.userId))!
    if (body.ratePerSecond) {
      const rate = BigInt(body.ratePerSecond)
      // The minimum budget must be able to cover the minimum number of blocks.
      if (rate < 1n || rate * BigInt(config.tickSeconds * config.minBudgetBlocks) > MAX_BUDGET) {
        return err(reply, 400, 'invalid-rate')
      }
    }
    if (body.available === true) {
      const rate = body.ratePerSecond !== undefined ? body.ratePerSecond : me.ratePerSecond
      if (!me.handle || !rate) return err(reply, 409, 'profile-incomplete')
      if (!me.address) return err(reply, 409, 'wallet-required')
      if (!(await calleeReady(me.address).catch(() => false))) return err(reply, 409, 'settler-not-set')
    }
    const updated = await updateProfile(me.id, body)
    if (!updated) return err(reply, 404, 'not-found')
    return { user: updated }
  })

  // The username is chosen once. These two routes are the only way to set it.
  app.get(
    '/usernames/:name',
    {
      preHandler: authed,
      schema: {
        params: {
          type: 'object',
          additionalProperties: false,
          required: ['name'],
          properties: { name: { type: 'string', pattern: '^[a-zA-Z0-9_]{1,40}$' } },
        },
      },
    },
    async (req, reply) => {
      if (await rateLimited('username-check', req.session!.userId, 30, config.rateLimits.windowSeconds)) return err(reply, 429, 'rate-limited')
      const name = (req.params as { name: string }).name.toLowerCase()
      const problem = usernameProblem(name)
      if (problem) return { available: false, reason: problem }
      return (await usernameTaken(name)) ? { available: false, reason: 'username-taken' } : { available: true }
    },
  )

  app.put('/me/username', { schema: { body: usernameBody }, preHandler: authed }, async (req, reply) => {
    if (await rateLimited('username-claim', req.session!.userId, 10, config.rateLimits.windowSeconds)) return err(reply, 429, 'rate-limited')
    const { username } = req.body as { username: string }
    const problem = usernameProblem(username)
    if (problem) return err(reply, 400, problem)
    const result = await claimUsername(req.session!.userId, username)
    if ('error' in result) return err(reply, 409, result.error)
    return { user: result.user }
  })

  // The wallet comes from Privy, never from the browser's word: it must be one of this user's embedded wallets.
  app.put('/me/wallet', { schema: { body: walletBody }, preHandler: authed }, async (req, reply) => {
    if (await rateLimited('wallet-link', req.session!.userId, 10, config.rateLimits.windowSeconds)) return err(reply, 429, 'rate-limited')
    const { address } = req.body as { address: string }
    const me = (await getUserById(req.session!.userId))!
    const did = await didOf(me.id)
    if (!did) return err(reply, 409, 'wallet-unavailable')
    const wallets = await getPrivyWallets(did).catch((error: unknown) => {
      log.warn('privy wallet lookup failed', { error })
      return null
    })
    if (!wallets) return err(reply, 502, 'sign-in-unavailable')
    if (!wallets.embedded.includes(address.toLowerCase())) return err(reply, 403, 'wallet-not-yours')
    const result = await attachWallet(me.id, address)
    if ('error' in result) return err(reply, 409, result.error)
    if (!(await setSessionAddress(sid(req), result.user.address as `0x${string}`)))
      return err(reply, 401, 'unauthorized')
    return { user: result.user }
  })

  app.get(
    '/users/:handle',
    {
      preHandler: authed,
      schema: {
        params: {
          type: 'object',
          additionalProperties: false,
          required: ['handle'],
          properties: { handle: { type: 'string', pattern: '^[a-z0-9_]{3,20}$' } },
        },
      },
    },
    async (req, reply) => {
      const u = await getUserByHandle((req.params as { handle: string }).handle)
      if (!u) return err(reply, 404, 'not-found')
      // Public profile: handle, rate, availability. Nothing else.
      return { handle: u.handle, ratePerSecond: u.ratePerSecond, available: u.available }
    },
  )

  // The pre-call microphone/network check can gather public STUN candidates only.
  // Production TURN credentials are issued after the selected call participants connect to signaling.
  app.get('/turn-credentials', { preHandler: authed }, () => ({
    iceServers: config.stunUrls.filter(url => /^stuns?:/i.test(url)).map(url => ({ urls: [url] })),
    turn: false,
    ttlSeconds: 0,
  }))

  // ---- calls ----
  app.post('/calls', { schema: { body: createCallBody }, preHandler: walletRequired }, async (req, reply) => {
    const body = req.body as { payee: string; budget: string; ratePerSecond?: string }
    // Per-account limit on call creation, counted before any other work (spec 8.10).
    if (await rateLimited('calls', req.session!.userId, config.rateLimits.callsPerUser, config.rateLimits.windowSeconds)) {
      return err(reply, 429, 'rate-limited')
    }
    if (!config.escrowAddress) return err(reply, 503, 'escrow-not-deployed')
    const payer = (await getUserById(req.session!.userId))!
    if (!payer.address) return err(reply, 409, 'wallet-required')
    const payee = await getUserByHandle(body.payee)
    if (!payee || !payee.available || !payee.ratePerSecond || !payee.address) return err(reply, 404, 'callee-unavailable')
    if (payee.id === payer.id) return err(reply, 400, 'cannot-call-self')
    // Cheap early answer; the atomic check (SET NX) below is the one that actually enforces R10.
    if ((await kv().exists(`lock:payer:${payer.address}`)) === 1) return err(reply, 409, 'already-in-call')
    // Also refuse when this wallet is already part of a call as the callee (ringing or talking).
    if (callOf.has(payer.address)) return err(reply, 409, 'already-in-call')
    if (!peers.has(payer.address)) return err(reply, 409, 'not-connected')
    if (!peers.has(payee.address)) return err(reply, 409, 'callee-offline')
    if (busyCallee.has(payee.address) || callOf.has(payee.address)) return err(reply, 409, 'callee-busy')
    // The payer must be paying the rate they were shown, not one changed a moment ago.
    if (body.ratePerSecond !== undefined && body.ratePerSecond !== payee.ratePerSecond) return err(reply, 409, 'rate-changed')

    const budget = BigInt(body.budget)
    const rate = BigInt(payee.ratePerSecond)
    const tick = BigInt(config.tickSeconds)
    if (budget < MIN_BUDGET || budget > MAX_BUDGET) return err(reply, 400, 'invalid-budget')
    // The budget must cover at least two blocks at call start.
    if (budget < rate * tick * BigInt(config.minBudgetBlocks)) return err(reply, 400, 'budget-too-small')
    if (!(await calleeReady(payee.address).catch(() => false))) return err(reply, 409, 'callee-not-ready')

    // expiry = now + ring timeout + (budget / rate) + safety margin, capped under MAX_DURATION.
    // "now" is chain time so clock skew cannot make openSession revert.
    const chainNow = Number((await chainClient().getBlock({ blockTag: 'latest' })).timestamp)
    const seconds = (budget + rate - 1n) / rate // ceil(budget / rate)
    const wanted = chainNow + config.ringTimeoutMs / 1000 + Number(seconds) + config.expirySafetyMarginSeconds
    const expiry = Math.min(wanted, chainNow + MAX_DURATION_SECONDS - config.expiryCapHeadroomSeconds)

    // Ring attempts: limited per payer-callee pair and per callee, so nobody can be harassed.
    const win = config.rateLimits.windowSeconds
    if (
      (await rateLimited('ring-pair', `${payer.id}:${payee.id}`, config.rateLimits.ringsPerPair, win)) ||
      (await rateLimited('ring-callee', payee.id, config.rateLimits.ringsPerCallee, win))
    ) {
      return err(reply, 429, 'rate-limited')
    }

    // One active call per payer wallet (R10). Placeholder first, then bound to the call id.
    const lockKey = `lock:payer:${payer.address}`
    const ttl = expiry - chainNow + 300
    if ((await kv().set(lockKey, 'pending', 'EX', ttl, 'NX')) !== 'OK') return err(reply, 409, 'already-in-call')
    let id = ''
    try {
      const salt: Hex = `0x${randomBytes(32).toString('hex')}`
      id = await createCall({
        payerId: payer.id,
        payeeId: payee.id,
        ratePerSecond: rate,
        budget,
        chainExpiry: expiry,
        salt,
      })
      await kv().set(lockKey, id, 'EX', ttl, 'XX')
      const call = (await getCall(id))!
      await registerLive(call)
      return {
        callId: id,
        escrow: escrowAddress(),
        chainId: ARC_TESTNET_CHAIN_ID,
        salt,
        payee: payee.address,
        budget: budget.toString(),
        expiry,
        ratePerSecond: rate.toString(),
        blockSeconds: config.tickSeconds,
        ringTimeoutSeconds: config.ringTimeoutMs / 1000,
      }
    } catch (e) {
      await kv().del(lockKey)
      if (e instanceof AlreadyInCall && id) {
        await cancelUnregistered(id)
        return err(reply, 409, 'already-in-call')
      }
      throw e
    }
  })

  app.post('/calls/:id/lock', { schema: { body: lockBody, params: uuidParams }, preHandler: walletRequired }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = req.body as { txHash: string }
    const result = await submitLock(req.session!.address!, id, body.txHash as Hex)
    if (!result.ok) return err(reply, result.code === 'not-found' ? 404 : 409, result.code ?? 'invalid-state')
    return { state: 'AWAITING_LOCK' }
  })

  app.get('/calls', { preHandler: authed }, async (req) => {
    const calls = await listCallsForUser(req.session!.userId)
    return { calls: calls.map((c) => callView(c, req.session!.userId)) }
  })

  app.get('/calls/:id', { preHandler: authed, schema: { params: uuidParams } }, async (req, reply) => {
    const call = await getCall((req.params as { id: string }).id)
    const uid = req.session!.userId
    // Participants only; anyone else gets the same answer as for a call that does not exist.
    if (!call || (call.payerId !== uid && call.payeeId !== uid)) return err(reply, 404, 'not-found')
    return callView(call, uid)
  })

  return app
}
