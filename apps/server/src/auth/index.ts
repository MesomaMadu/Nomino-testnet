import { createHash, randomBytes } from 'node:crypto'
import type { Address } from 'viem'
import { config } from '../config.ts'
import { kv } from '../db/index.ts'

/**
 * Sessions. After Privy has confirmed who the user is, the server issues its own opaque 256-bit
 * session id (sess:{hash}) in an HttpOnly cookie. The cookie value is never stored as is: only its hash
 * is the Redis key, so a Redis read does not hand out working sessions.
 */

export interface Session {
  userId: string
  /** Null until the user has created or imported a wallet. Calling needs one. */
  address: Address | null
  /** Wall-clock sign-in time in ms: the absolute lifetime counts from here. */
  createdAt: number
}

/** A session that has a wallet: what the live connection and calls require. */
export type WalletSession = Session & { address: Address }

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')
const SID = /^[0-9a-f]{64}$/

export async function createSession(userId: string, address: Address | null): Promise<string> {
  const sid = randomBytes(32).toString('hex')
  const value: Session = { userId, address, createdAt: Date.now() }
  await kv().set(`sess:${sha256(sid)}`, JSON.stringify(value), 'EX', config.sessionIdleSeconds)
  return sid
}

export async function getSession(sid: string | undefined): Promise<Session | null> {
  if (!sid || !SID.test(sid)) return null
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

/** Records the wallet on a live session without changing its lifetime. */
export async function setSessionAddress(sid: string | undefined, address: Address): Promise<boolean> {
  if (!sid || !SID.test(sid)) return false
  const redisKey = `sess:${sha256(sid)}`
  const raw = await kv().get(redisKey)
  if (!raw) return false
  const session = JSON.parse(raw) as Session
  return (await kv().set(redisKey, JSON.stringify({ ...session, address }), 'KEEPTTL', 'XX')) === 'OK'
}

export async function destroySession(sid: string | undefined) {
  if (sid && SID.test(sid)) await kv().del(`sess:${sha256(sid)}`)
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
