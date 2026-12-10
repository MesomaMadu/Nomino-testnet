import type { IncomingMessage, ServerResponse } from 'node:http'
import type { FastifyInstance } from 'fastify'
import { migrate } from '../apps/server/src/db/index.ts'
import { buildApp } from '../apps/server/src/http/routes.ts'
import { migrateAllLegacyIdentities } from '../apps/server/src/web/identity.ts'
import { registerWeb } from '../apps/server/src/web/routes.ts'

let appPromise: Promise<FastifyInstance> | null = null

async function getApp(): Promise<FastifyInstance> {
  if (!appPromise) {
    appPromise = (async () => {
      await migrate()
      await migrateAllLegacyIdentities()
      const app = await buildApp()
      await registerWeb(app)
      await app.ready()
      return app
    })().catch((err) => {
      appPromise = null
      throw err
    })
  }
  return appPromise
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const app = await getApp()
    // Strip the /api mount prefix so Fastify sees /auth/privy, /web/account, /me, /healthz, etc.
    const rawUrl = req.url || '/'
    req.url = rawUrl.replace(/^\/api(?=\/|\?|$)/, '') || '/'
    await new Promise<void>((resolve, reject) => {
      res.once('finish', resolve)
      res.once('close', resolve)
      res.once('error', reject)
      app.server.emit('request', req, res)
    })
  } catch (err) {
    console.error('[nomino/api] startup error:', err)
    if (!res.headersSent) {
      res.statusCode = 500
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ error: 'internal' }))
    }
  }
}
