import { CALL } from '../../../../packages/shared/src/config/call.ts'
import { config } from '../config.ts'
import { buildApp } from '../http/routes.ts'
import { serveWeb } from './transport.ts'
import { db, migrate } from '../db/index.ts'
import { migrateAllLegacyIdentities } from './identity.ts'
import { registerWeb } from './routes.ts'
import { enqueue, pingPeers, restore, sweep } from './signaling.ts'

await migrate()
await migrateAllLegacyIdentities()
// This signaling service has a single writer. Take a session lock before recovering
// interrupted calls so a second service cannot terminate the first one's sessions.
const leader = await db().connect()
if (!(await leader.query('select pg_try_advisory_lock(727004) as acquired')).rows[0].acquired)
  throw Error('Another web signaling server is running')
leader.on('error', () => process.exit(1))
await restore()
const http = await buildApp()
await registerWeb(http)
await http.ready()
serveWeb(http)
setInterval(pingPeers, CALL.HEARTBEAT_MS)
async function scheduleSweep() {
  await enqueue(sweep)
  setTimeout(scheduleSweep, 200)
}
void scheduleSweep()
console.info('Nomino web API and signaling listening on', config.port)
