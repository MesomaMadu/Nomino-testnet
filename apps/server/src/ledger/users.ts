import { randomUUID } from 'node:crypto'
import { db } from '../db/index.ts'

export interface User {
  id: string
  /** Null until the user has created or imported a wallet. */
  address: string | null
  handle: string | null
  ratePerSecond: string | null
  available: boolean
}

interface Row {
  id: string
  address: string | null
  handle: string | null
  rate_per_second: string | null
  available: boolean
}

const toUser = (r: Row): User => ({
  id: r.id,
  address: r.address,
  handle: r.handle,
  ratePerSecond: r.rate_per_second,
  available: r.available,
})

const COLS = 'id, address, handle, rate_per_second, available'

/** Finds or creates the user for a Privy id. */
export async function upsertPrivyUser(did: string): Promise<User> {
  const { rows } = await db().query<Row>(
    `insert into users (id, privy_did) values ($1, $2)
     on conflict (privy_did) where privy_did is not null do update set privy_did = excluded.privy_did
     returning ${COLS}`,
    [randomUUID(), did],
  )
  return toUser(rows[0])
}

export async function getUserById(id: string): Promise<User | null> {
  const { rows } = await db().query<Row>(`select ${COLS} from users where id = $1`, [id])
  return rows[0] ? toUser(rows[0]) : null
}

export async function getUserByAddress(address: string): Promise<User | null> {
  const { rows } = await db().query<Row>(`select ${COLS} from users where address = $1`, [address.toLowerCase()])
  return rows[0] ? toUser(rows[0]) : null
}

export async function getUserByHandle(handle: string): Promise<User | null> {
  const { rows } = await db().query<Row>(`select ${COLS} from users where handle = $1`, [handle.toLowerCase()])
  return rows[0] ? toUser(rows[0]) : null
}

export async function listAvailable(limit = 50): Promise<User[]> {
  const { rows } = await db().query<Row>(
    `select ${COLS} from users where available and handle is not null and rate_per_second is not null and address is not null
     order by created_at desc limit $1`,
    [limit],
  )
  return rows.map(toUser)
}

// ---- usernames ----

/** Names nobody may claim: the platform's own, and words that read like staff or like a wallet address. */
const RESERVED = new Set([
  'admin', 'administrator', 'root', 'support', 'help', 'helpdesk', 'official', 'staff', 'team', 'moderator', 'mod',
  'system', 'platform', 'service', 'security', 'billing', 'payments', 'payment', 'wallet', 'escrow', 'settler',
  'privy', 'arc', 'circle', 'usdc', 'eurc', 'calls', 'call', 'api', 'www', 'app', 'null', 'undefined', 'anonymous',
  'everyone', 'nobody', 'me', 'you', 'self',
])
const RESERVED_PREFIXES = ['admin', 'support', 'official', 'circle', 'arc_', 'privy']

export type UsernameProblem = 'invalid-username' | 'reserved-username'

/** Lowercase letters, digits and underscore only (so look-alike letters from other scripts cannot be used). */
export function usernameProblem(raw: string): UsernameProblem | null {
  const name = raw.toLowerCase()
  if (!/^[a-z0-9_]{3,20}$/.test(name)) return 'invalid-username'
  if (/^_|_$|__/.test(name)) return 'invalid-username'
  if (/^[0-9_]+$/.test(name)) return 'invalid-username'
  if (/^0x[0-9a-f_]*$/.test(name)) return 'invalid-username' // looks like a wallet address
  if (RESERVED.has(name) || RESERVED_PREFIXES.some((p) => name.startsWith(p))) return 'reserved-username'
  return null
}

export async function usernameTaken(name: string): Promise<boolean> {
  const { rows } = await db().query(`select 1 from users where handle = $1`, [name.toLowerCase()])
  return rows.length > 0
}

/**
 * The username is chosen once and never changes. The conditional update and the unique index make two
 * people claiming the same name at the same moment safe: exactly one wins.
 */
export async function claimUsername(id: string, raw: string): Promise<{ user: User } | { error: 'username-taken' | 'username-set' }> {
  try {
    const { rows } = await db().query<Row>(
      `update users set handle = $2 where id = $1 and handle is null returning ${COLS}`,
      [id, raw.toLowerCase()],
    )
    if (rows[0]) return { user: toUser(rows[0]) }
    return { error: 'username-set' }
  } catch (err) {
    if ((err as { code?: string }).code === '23505') return { error: 'username-taken' }
    throw err
  }
}

// ---- wallet ----

/** The wallet is attached once; later calls are bound to it, so it cannot change. */
export async function attachWallet(id: string, address: string): Promise<{ user: User } | { error: 'wallet-already-set' | 'wallet-in-use' }> {
  try {
    const { rows } = await db().query<Row>(
      `update users set address = $2 where id = $1 and (address is null or address = $2) returning ${COLS}`,
      [id, address.toLowerCase()],
    )
    if (rows[0]) return { user: toUser(rows[0]) }
    return { error: 'wallet-already-set' }
  } catch (err) {
    if ((err as { code?: string }).code === '23505') return { error: 'wallet-in-use' }
    throw err
  }
}

export type ProfilePatch = { ratePerSecond?: string | null; available?: boolean }

export async function updateProfile(id: string, patch: ProfilePatch): Promise<User | null> {
  const sets: string[] = []
  const vals: unknown[] = [id]
  if (patch.ratePerSecond !== undefined) {
    vals.push(patch.ratePerSecond)
    sets.push(`rate_per_second = $${vals.length}`)
  }
  if (patch.available !== undefined) {
    vals.push(patch.available)
    sets.push(`available = $${vals.length}`)
  }
  if (sets.length === 0) return getUserById(id)
  const { rows } = await db().query<Row>(`update users set ${sets.join(', ')} where id = $1 returning ${COLS}`, vals)
  return rows[0] ? toUser(rows[0]) : null
}
