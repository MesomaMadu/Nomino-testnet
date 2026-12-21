import { CALL } from '../../../../packages/shared/src/config/call.ts'
import { config } from '../config.ts'
import { buildApp } from '../http/routes.ts'
import { serveWeb } from './transport.ts'
import { migrate } from '../db/index.ts'
import { migrateAllLegacyIdentities } from './identity.ts'
import { registerWeb } from './routes.ts'
import { enqueue, pingPeers, restore, sweep } from './signaling.ts'

await migrate()
await migrateAllLegacyIdentities()
await restore()
const http = await buildApp()
await registerWeb(http)
await http.ready()
serveWeb(http)
setInterval(pingPeers, CALL.HEARTBEAT_MS)
async function scheduleSweep() {
  await enqueue(sweep)
  setTimeout(scheduleSweep, 1000)
}
void scheduleSweep()
console.info('Nomino web API and signaling listening on', config.port)
