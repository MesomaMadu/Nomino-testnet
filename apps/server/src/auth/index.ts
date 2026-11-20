import { createHash, randomBytes } from 'node:crypto'
import { verifyMessage, type Address, type Hex } from 'viem'
import { parseSiweMessage, validateSiweMessage } from 'viem/siwe'
import { ARC_TESTNET_CHAIN_ID, config } from '../config.ts'
import { kv } from '../db/index.ts'
import { upsertUser } from '../ledger/users.ts'

/**
 * Sign-In With Ethereum. Nonces are single-use (nonce:{value}); sessions are opaque
 * 256-bit ids kept server-side (sess:{id}). The cookie value is never stored as-is:
 * only its hash is the Redis key, so a Redis read does not hand out working sessions.
 */

export interface Session {
  userId: string
  address: Address
  /** Wall-clock sign-in time in ms: the absolute lifetime counts from here. */
  createdAt: number
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

export async function issueNonce(): Promise<string> {
  const nonce = randomBytes(16).toString('hex')
  await kv().set(`nonce:${nonce}`, '1', 'EX', config.nonceTtlSeconds)
  return nonce
}

/** Single use: GETDEL removes the nonce in the same step that checks it. */
async function consumeNonce(nonce: string): Promise<boolean> {
  return (await kv().getdel(`nonce:${nonce}`)) !== null
}

/**
 * EIP-4361 checks (spec 8.3): domain, URI, chain id, time window and nonce, then the signature.
 * v1 accepts plain wallets (EOA) only, so verification is local and needs no network call.
 */
export async function verifySiwe(
  message: string,
  signature: Hex,
  expectedDomain: string,
  expectedOrigin: string,
): Promise<Address | null> {
  const parsed = parseSiweMessage(message)
  if (!parsed.address || !parsed.nonce || !parsed.chainId || !parsed.uri || !parsed.issuedAt) return null
  if (parsed.version !== '1') return null
  if (parsed.chainId !== ARC_TESTNET_CHAIN_ID) return null
  if (!parsed.expirationTime) return null
  if (!validateSiweMessage({ message: parsed, domain: expectedDomain, address: parsed.address })) return null
  // The URI must be the site the request came from, not merely any allowed site.
  let uriOrigin: string
  try {
    uriOrigin = new URL(parsed.uri).origin
  } catch {
    return null
  }
  if (uriOrigin !== expectedOrigin) return null
  // Issued-at must be recent and not in the future (clock skew allowance: 60 s).
  const issued = parsed.issuedAt.getTime()
  if (issued > Date.now() + 60_000 || Date.now() - issued > config.nonceTtlSeconds * 1000) return null
  if (!(await consumeNonce(parsed.nonce))) return null

  const ok = await verifyMessage({ address: parsed.address, message, signature }).catch(() => false)
  return ok ? (parsed.address.toLowerCase() as Address) : null
}

export async function createSession(address: Address): Promise<string> {
  const user = await upsertUser(address)
  const sid = randomBytes(32).toString('hex')
  const value: Session = { userId: user.id, address, createdAt: Date.now() }
  await kv().set(`sess:${sha256(sid)}`, JSON.stringify(value), 'EX', config.sessionIdleSeconds)
  return sid
}

export async function getSession(sid: string | undefined): Promise<Session | null> {
  if (!sid || !/^[0-9a-f]{64}$/.test(sid)) return null
  const redisKey = `sess:${sha256(sid)}`
  const raw = await kv().get(redisKey)
  if (!raw) return null
  const session = JSON.parse(raw) as Session
  const remainingMs = session.createdAt + config.sessionAbsoluteSeconds * 1000 - Date.now()
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    await kv().del(redisKey) // absolute expiry: signing in again is the only way back
    return null
  }
  // Sliding idle window, never past the absolute deadline.
  await kv().pexpire(redisKey, Math.min(config.sessionIdleSeconds * 1000, remainingMs))
  return session
}

export async function destroySession(sid: string | undefined) {
  if (sid && /^[0-9a-f]{64}$/.test(sid)) await kv().del(`sess:${sha256(sid)}`)
}

/**
 * WebSocket ticket. Some edges drop Origin (and fetch metadata) on the WebSocket handshake, so the
 * page cannot be proven by headers. A page proves itself instead by asking for a ticket with an
 * authenticated, origin-checked POST. The ticket is single use, lives 30 seconds and travels in the
 * Sec-WebSocket-Protocol header, never in the URL. A cross-site page cannot obtain one.
 */
const WS_TICKET_TTL_SECONDS = 30

export async function issueWsTicket(address: string): Promise<string> {
  const ticket = randomBytes(16).toString('hex')
  await kv().set(`wsticket:${sha256(ticket)}`, address.toLowerCase(), 'EX', WS_TICKET_TTL_SECONDS)
  return ticket
}

/** Returns the address the ticket was issued to, or null when it is unknown, used or expired. */
export async function consumeWsTicket(ticket: string): Promise<string | null> {
  if (!/^[0-9a-f]{32}$/.test(ticket)) return null
  return kv().getdel(`wsticket:${sha256(ticket)}`)
}
