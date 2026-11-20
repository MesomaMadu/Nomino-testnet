import { randomUUID } from 'node:crypto'
import { db } from '../db/index.ts'

export interface User {
  id: string
  address: string
  handle: string | null
  ratePerSecond: string | null
  available: boolean
}

interface Row {
  id: string
  address: string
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

export async function upsertUser(address: string): Promise<User> {
  const { rows } = await db().query<Row>(
    `insert into users (id, address) values ($1, $2)
     on conflict (address) do update set address = excluded.address
     returning ${COLS}`,
    [randomUUID(), address.toLowerCase()],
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
    `select ${COLS} from users where available and handle is not null and rate_per_second is not null
     order by created_at desc limit $1`,
    [limit],
  )
  return rows.map(toUser)
}

export type ProfilePatch = { handle?: string | null; ratePerSecond?: string | null; available?: boolean }

/** Returns null when the handle is already taken. */
export async function updateProfile(id: string, patch: ProfilePatch): Promise<User | null> {
  const sets: string[] = []
  const vals: unknown[] = [id]
  if (patch.handle !== undefined) {
    vals.push(patch.handle === null ? null : patch.handle.toLowerCase())
    sets.push(`handle = $${vals.length}`)
  }
  if (patch.ratePerSecond !== undefined) {
    vals.push(patch.ratePerSecond)
    sets.push(`rate_per_second = $${vals.length}`)
  }
  if (patch.available !== undefined) {
    vals.push(patch.available)
    sets.push(`available = $${vals.length}`)
  }
  if (sets.length === 0) return getUserById(id)
  try {
    const { rows } = await db().query<Row>(
      `update users set ${sets.join(', ')} where id = $1 returning ${COLS}`,
      vals,
    )
    return rows[0] ? toUser(rows[0]) : null
  } catch (err) {
    if ((err as { code?: string }).code === '23505') return null
    throw err
  }
}
