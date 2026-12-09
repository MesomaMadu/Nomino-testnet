import { db } from '../db/index.ts'
import { generateId } from '../../../../packages/shared/src/nomino-id.ts'

// Retain the reservation when an account is deleted. One transaction assigns the ID
// and serializes concurrent first sign-ins (including accounts predating v4).
export async function ensureIdentity(userId: string) {
  const client = await db().connect()
  try {
    await client.query('begin')
    const user = (await client.query('select nomino_id from users where id=$1 for update', [userId])).rows[0]
    if (!user) throw Error('unknown-account')
    let id = user.nomino_id as string | null
    while (!id) {
      const candidate = generateId()
      const reserved = await client.query('insert into nomino_ids(id) values($1) on conflict do nothing', [
        candidate,
      ])
      if (reserved.rowCount) {
        id = candidate
        await client.query('update users set nomino_id=$2, rate_confirmed=true where id=$1', [userId, id])
      }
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
