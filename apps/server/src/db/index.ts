import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { Redis } from 'ioredis'
import { config } from '../config.ts'
import { log } from '../log.ts'

/** PostgreSQL (durable records) and Redis — or Postgres-backed KV fallback on serverless. */

// numeric(78,0) must reach the app as an exact string, never a float.
pg.types.setTypeParser(1700, (v) => v)
// bigint (chain_expiry) as an exact string too.
pg.types.setTypeParser(20, (v) => v)

export interface KvMultiLike {
  hset(key: string, fields: Record<string, string>): KvMultiLike
  expire(key: string, seconds: number): KvMultiLike
  exec(): Promise<unknown>
}

export interface KvLike {
  get(key: string): Promise<string | null>
  set(key: string, value: string, ...args: (string | number)[]): Promise<'OK' | null>
  del(key: string): Promise<number>
  exists(key: string): Promise<number>
  pexpire(key: string, ms: number): Promise<number>
  getdel(key: string): Promise<string | null>
  multi(): KvMultiLike
}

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
        // keep original connection string if URL parsing fails
      }
    }
    pool = new pg.Pool({
      connectionString,
      max: process.env.VERCEL ? Math.min(config.pgPoolMax, 4) : config.pgPoolMax,
      ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    })
    // An idle client erroring (database restart) must not take the process down.
    pool.on('error', (error) => log.warn('postgres pool error', { error }))
  }
  return pool
}

const hasRedis = () => Boolean(process.env.REDIS_URL?.trim())

/** Supabase/Postgres KV fallback used on serverless deployments when REDIS_URL is not configured. */
function createPgKv(): KvLike {
  return {
    async get(key) {
      const { rows } = await db().query<{ v: string }>(
        'select v from app_kv where k = $1 and (expires_at is null or expires_at > now())',
        [key],
      )
      return rows[0]?.v ?? null
    },
    async set(key, value, ...args) {
      const upper = args.map((a) => String(a).toUpperCase())
      const exIdx = upper.indexOf('EX')
      const exSec = exIdx >= 0 ? Number(args[exIdx + 1]) : null
      const keepTtl = upper.includes('KEEPTTL')
      const nx = upper.includes('NX')
      const xx = upper.includes('XX')

      if (xx && keepTtl) {
        const res = await db().query(
          'update app_kv set v = $2 where k = $1 and (expires_at is null or expires_at > now())',
          [key, value],
        )
        return (res.rowCount ?? 0) > 0 ? 'OK' : null
      }
      if (xx) {
        const res = await db().query(
          `update app_kv
           set v = $2, expires_at = case when $3::int is null then null else now() + ($3::int * interval '1 second') end
           where k = $1 and (expires_at is null or expires_at > now())`,
          [key, value, exSec],
        )
        return (res.rowCount ?? 0) > 0 ? 'OK' : null
      }
      if (nx) {
        const res = await db().query(
          `insert into app_kv(k, v, expires_at)
           values ($1, $2, case when $3::int is null then null else now() + ($3::int * interval '1 second') end)
           on conflict (k) do update
             set v = excluded.v, expires_at = excluded.expires_at
             where app_kv.expires_at is not null and app_kv.expires_at <= now()`,
          [key, value, exSec],
        )
        return (res.rowCount ?? 0) > 0 ? 'OK' : null
      }
      await db().query(
        `insert into app_kv(k, v, expires_at)
         values ($1, $2, case when $3::int is null then null else now() + ($3::int * interval '1 second') end)
         on conflict (k) do update set v = excluded.v, expires_at = excluded.expires_at`,
        [key, value, exSec],
      )
      return 'OK'
    },
    async del(key) {
      const res = await db().query('delete from app_kv where k = $1', [key])
      return res.rowCount ?? 0
    },
    async exists(key) {
      const { rows } = await db().query<{ ok: number }>(
        'select 1 as ok from app_kv where k = $1 and (expires_at is null or expires_at > now())',
        [key],
      )
      return rows.length > 0 ? 1 : 0
    },
    async pexpire(key, ms) {
      const res = await db().query(
        "update app_kv set expires_at = now() + ($2::bigint * interval '1 millisecond') where k = $1",
        [key, Math.max(1, Math.floor(ms))],
      )
      return (res.rowCount ?? 0) > 0 ? 1 : 0
    },
    async getdel(key) {
      const { rows } = await db().query<{ v: string }>(
        'delete from app_kv where k = $1 and (expires_at is null or expires_at > now()) returning v',
        [key],
      )
      return rows[0]?.v ?? null
    },
    multi() {
      const pending = new Map<string, { value?: string; ttlSec?: number }>()
      const chain: KvMultiLike = {
        hset(key, fields) {
          const entry = pending.get(key) ?? {}
          entry.value = JSON.stringify(fields)
          pending.set(key, entry)
          return chain
        },
        expire(key, seconds) {
          const entry = pending.get(key) ?? {}
          entry.ttlSec = seconds
          pending.set(key, entry)
          return chain
        },
        async exec() {
          for (const [key, entry] of pending) {
            if (entry.value !== undefined) {
              await db().query(
                `insert into app_kv(k, v, expires_at)
                 values ($1, $2, case when $3::int is null then null else now() + ($3::int * interval '1 second') end)
                 on conflict (k) do update set v = excluded.v, expires_at = excluded.expires_at`,
                [key, entry.value, entry.ttlSec ?? null],
              )
            } else if (entry.ttlSec !== undefined) {
              await db().query(
                "update app_kv set expires_at = now() + ($2::int * interval '1 second') where k = $1",
                [key, entry.ttlSec],
              )
            }
          }
          return []
        },
      }
      return chain
    },
  }
}

let redis: Redis | undefined
let pgKvInstance: KvLike | undefined

export function kv(): KvLike {
  if (hasRedis()) {
    redis ??= new Redis(config.redisUrl(), { maxRetriesPerRequest: 2 })
    return redis as unknown as KvLike
  }
  pgKvInstance ??= createPgKv()
  return pgKvInstance
}

/** BullMQ needs its own connection with unlimited retries. */
export function queueConnection(): Redis {
  return new Redis(config.redisUrl(), { maxRetriesPerRequest: null })
}

const APP_KV_DDL = `
alter table users add column if not exists avatar_url text;
alter table users add column if not exists email text;
create table if not exists app_kv (
  k text primary key,
  v text not null,
  expires_at timestamptz
);
create index if not exists app_kv_exp on app_kv (expires_at) where expires_at is not null;
create table if not exists web_signals (
  id bigserial primary key,
  recipient uuid not null,
  device text,
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists web_signals_rcpt on web_signals (recipient, id);
`

/** Server and worker both migrate on boot; an advisory lock makes concurrent starts safe. */
export async function migrate(): Promise<void> {
  const localSchema = fileURLToPath(new URL('../ledger/schema.sql', import.meta.url))
  const cwdSchema = resolve(process.cwd(), 'apps/server/src/ledger/schema.sql')
  const schemaPath = existsSync(localSchema) ? localSchema : cwdSchema
  const sql = readFileSync(schemaPath, 'utf8')
  const client = await db().connect()
  try {
    await client.query('select pg_advisory_lock(727001)')
    await client.query(sql)
    await client.query(APP_KV_DDL)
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
  if (hasRedis()) {
    // INCR and EXPIRE NX in one transaction: the window always has an expiry, even if this
    // process dies right after, so a counter can never be stuck blocking someone forever.
    redis ??= new Redis(config.redisUrl(), { maxRetriesPerRequest: 2 })
    const res = await redis.multi().incr(k).expire(k, windowSeconds, 'NX').exec()
    const n = Number(res?.[0]?.[1] ?? 0)
    return n > limit
  }
  const { rows } = await db().query<{ n: number }>(
    `insert into app_kv(k, v, expires_at)
     values ($1, '1', now() + ($2::int * interval '1 second'))
     on conflict (k) do update
       set v = case when app_kv.expires_at is null or app_kv.expires_at <= now() then '1' else (app_kv.v::int + 1)::text end,
           expires_at = case when app_kv.expires_at is null or app_kv.expires_at <= now() then excluded.expires_at else app_kv.expires_at end
     returning v::int as n`,
    [k, windowSeconds],
  )
  return Number(rows[0]?.n ?? 0) > limit
}
