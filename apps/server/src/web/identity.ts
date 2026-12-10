import { db } from '../db/index.ts'
import { generateId } from '../../../../packages/shared/src/nomino-id.ts'

async function assignNumericId(client: { query: (sql: string, params?: unknown[]) => Promise<{ rowCount: number | null; rows: Record<string, unknown>[] }> }, userId: string, oldId: string | null): Promise<string> {
  let nextId: string | null = null
  while (!nextId) {
    const candidate = generateId()
    const reserved = await client.query('insert into nomino_ids(id) values($1) on conflict do nothing', [
      candidate,
    ])
    if (reserved.rowCount) {
      nextId = candidate
      await client.query('update users set nomino_id=$2, rate_confirmed=true where id=$1', [userId, nextId])
      if (oldId && oldId !== nextId) {
        // Update saved contact labels referencing this peer's old alphanumeric ID (avoiding duplicate rows)
        await client.query(
          `delete from web_contact_labels a
           where (a.peer=$1 or a.target=$3) and a.target=$3
             and exists (select 1 from web_contact_labels b where b.owner=a.owner and b.target=$2)`,
          [userId, nextId, oldId],
        )
        await client.query(
          'update web_contact_labels set target=$2, peer=coalesce(peer,$1) where (peer=$1 or target=$3) and target=$3',
          [userId, nextId, oldId],
        )
        // Update historical call targets referencing the old alphanumeric ID
        await client.query('update web_calls set target=$1 where target=$2', [nextId, oldId])
      }
    }
  }
  return nextId
}

// Retain the reservation when an account is deleted. One transaction assigns the ID
// and serializes concurrent first sign-ins (including accounts predating v4).
export async function ensureIdentity(userId: string) {
  const client = await db().connect()
  try {
    await client.query('begin')
    const user = (await client.query('select nomino_id from users where id=$1 for update', [userId])).rows[0]
    if (!user) throw Error('unknown-account')
    let id = user.nomino_id as string | null
    if (!id || !/^\d{12}$/.test(id)) {
      id = await assignNumericId(client, userId, id)
    }
    await client.query('update users set rate_confirmed=true where id=$1 and rate_confirmed=false', [userId])
    await client.query('commit')
    return id
  } catch (error) {
    await client.query('rollback')
    throw error
  } finally {
    client.release()
  }
}

/**
 * Migrates every existing user (and all saved contact labels / call targets referencing them)
 * from legacy alphanumeric Nomino IDs to cryptographically random 12-digit numeric IDs.
 * Idempotent and safe to run on startup.
 */
export async function migrateAllLegacyIdentities(): Promise<number> {
  const { rows } = await db().query<{ id: string; nomino_id: string | null }>(
    "select id, nomino_id from users where nomino_id is null or nomino_id !~ '^[0-9]{12}$'",
  )
  let migrated = 0
  for (const row of rows) {
    await ensureIdentity(row.id)
    migrated++
  }
  // Also normalize any lingering web_contact_labels rows where peer already has a numeric nomino_id
  await db().query(
    `delete from web_contact_labels a
     using users u
     where a.peer = u.id
       and u.nomino_id ~ '^[0-9]{12}$'
       and a.target not like '@%'
       and a.target <> u.nomino_id
       and exists (select 1 from web_contact_labels b where b.owner = a.owner and b.target = u.nomino_id)`,
  )
  await db().query(
    `update web_contact_labels l
     set target = u.nomino_id
     from users u
     where l.peer = u.id
       and u.nomino_id ~ '^[0-9]{12}$'
       and l.target not like '@%'
       and l.target <> u.nomino_id`,
  )
  return migrated
}
