import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { Redis } from 'ioredis'
import { config } from '../config.ts'
import { log } from '../log.ts'

/** PostgreSQL (durable records) and Redis (live state, sessions, nonces, locks, rate limits). */

// numeric(78,0) must reach the app as an exact string, never a float.
pg.types.setTypeParser(1700, (v) => v)
// bigint (chain_expiry) as an exact string too.
pg.types.setTypeParser(20, (v) => v)

let pool: pg.Pool | undefined
export function db(): pg.Pool {
  if (!pool) {
    const raw = config.databaseUrl()
    const needsSsl =
      /supabase\.(co|com)|sslmode=(require|verify-ca|verify-full)/i.test(raw) &&
      !/@(127\.0\.0\.1|localhost)(:|\/)/i.test(raw)
    let connectionString = raw
    if (needsSsl) {
      try {
        const u = new URL(raw)
        u.searchParams.delete('sslmode')
        connectionString = u.toString()
      } catch {
        // leave raw string as-is if unparseable
      }
    }
    pool = new pg.Pool({
      connectionString,
      max: config.pgPoolMax,
      ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    })
    // An idle client erroring (database restart) must not take the process down.
    pool.on('error', (error) => log.warn('postgres pool error', { error }))
  }
  return pool
}

let redis: Redis | undefined
export function kv(): Redis {
  redis ??= new Redis(config.redisUrl(), { maxRetriesPerRequest: 2 })
  return redis
}

/** BullMQ needs its own connection with unlimited retries. */
export function queueConnection(): Redis {
  return new Redis(config.redisUrl(), { maxRetriesPerRequest: null })
}

/** Server and worker both migrate on boot; an advisory lock makes concurrent starts safe. */
export async function migrate(): Promise<void> {
  const sql = readFileSync(fileURLToPath(new URL('../ledger/schema.sql', import.meta.url)), 'utf8')
  const client = await db().connect()
  try {
    await client.query('select pg_advisory_lock(727001)')
    await client.query(sql)
  } finally {
    await client.query('select pg_advisory_unlock(727001)').catch(() => undefined)
    client.release()
  }
}

export async function closeAll(): Promise<void> {
  await pool?.end()
  redis?.disconnect()
}

/** Fixed-window counter: returns true when the caller is over the limit (rl:{scope}:{key}). */
export async function rateLimited(scope: string, key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const k = `rl:${scope}:${key}`
  // INCR and EXPIRE NX in one transaction: the window always has an expiry, even if this
  // process dies right after, so a counter can never be stuck blocking someone forever.
  const res = await kv().multi().incr(k).expire(k, windowSeconds, 'NX').exec()
  const n = Number(res?.[0]?.[1] ?? 0)
  return n > limit
}
