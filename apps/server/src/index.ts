import type { Duplex } from 'node:stream'
import { WebSocketServer } from 'ws'
import { config } from './config.ts'
import { consumeWsTicket, getSession } from './auth/index.ts'
import { assertArcTestnet } from './chain/client.ts'
import { migrate } from './db/index.ts'
import { HSTS, buildApp, originOk, parseCookies, requestOrigin } from './http/routes.ts'
import { log, setComponent } from './log.ts'
import { setGauge, startMetricsServer } from './metrics.ts'
import { lives, peers } from './signaling/rooms.ts'
import { attach, startHeartbeat } from './signaling/index.ts'
import { reapOrphans, recoverOnBoot } from './signaling/calls.ts'

setComponent('server')
await migrate()
try {
  await assertArcTestnet()
} catch (e) {
  const message = e instanceof Error ? e.message : String(e)
  // A wrong chain is fatal (R23). An unreachable RPC is only a warning at boot.
  if (message.includes('only Arc Testnet')) throw e
  log.warn('chain check skipped', { reason: message.split('\n')[0] })
}
const recovered = await recoverOnBoot()
if (recovered.ended || recovered.requeued) {
  log.info('boot recovery', { ended: recovered.ended, requeued: recovered.requeued })
}

const app = await buildApp()

// Authentication completes BEFORE the upgrade is accepted (R3).
const wss = new WebSocketServer({
  noServer: true,
  maxPayload: config.maxMessageBytes,
  // The one-time ticket rides alone in Sec-WebSocket-Protocol (some edges forward only the first value).
  // Whichever protocol the client offered is echoed back; the ticket was already used up at the door.
  handleProtocols: (protocols) => [...protocols].find((p) => p === 'calls.v1' || p.startsWith('ticket.')) ?? false,
})

function refuse(socket: Duplex, status: string) {
  // end() flushes the status line before closing; destroy() could drop it.
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nStrict-Transport-Security: ${HSTS}\r\n\r\n`)
}

app.server.on('upgrade', (req, socket, head) => {
  // Node stops watching the socket once 'upgrade' fires: a reset during the session lookup would
  // otherwise surface as an unhandled error and bring the whole server down.
  socket.on('error', () => socket.destroy())
  void (async () => {
    try {
      const url = new URL(req.url ?? '/', 'http://internal')
      const why = (reason: string, status: string) => {
        log.warn('websocket upgrade refused', {
          reason,
          path: url.pathname,
          origin: req.headers.origin ?? null,
          fetchSite: req.headers['sec-fetch-site'] ?? null,
          host: req.headers.host ?? null,
          forwardedHost: req.headers['x-forwarded-host'] ?? null,
          hasSession: Boolean(parseCookies(req.headers.cookie)[config.cookieName]),
          protocols: String(req.headers['sec-websocket-protocol'] ?? '').split(',').map((x) => (x.trim().startsWith('ticket.') ? `ticket.<${x.trim().length - 7} chars>` : x.trim())).join(' | ') || null,
          headerNames: Object.keys(req.headers).filter((n) => !/cookie|authorization/i.test(n)).join(','),
        })
        refuse(socket, status)
      }
      if (url.pathname !== '/ws') return why('path', '404 Not Found')
      let ticketAddress: string | null = null
      if (!originOk(requestOrigin(req.headers))) {
        // A present but foreign Origin is always refused.
        if (req.headers.origin !== undefined) return why('origin', '403 Forbidden')
        // The edge dropped Origin: the page must prove itself with a single-use ticket.
        const offered = String(req.headers['sec-websocket-protocol'] ?? '').split(',').map((x) => x.trim())
        const ticket = offered.find((x) => x.startsWith('ticket.'))?.slice('ticket.'.length)
        ticketAddress = ticket ? await consumeWsTicket(ticket).catch(() => null) : null
        if (!ticketAddress) return why('origin-or-ticket', '403 Forbidden')
      }
      const session = await getSession(parseCookies(req.headers.cookie)[config.cookieName]).catch(() => null)
      if (!session) return why('session', '401 Unauthorized')
      if (!session.address) return why('wallet', '409 Conflict')
      if (ticketAddress && ticketAddress !== session.address.toLowerCase()) return why('ticket-owner', '403 Forbidden')
      wss.handleUpgrade(req, socket, head, (ws) => attach(ws, { ...session, address: session.address! }))
    } catch {
      refuse(socket, '400 Bad Request')
    }
  })()
})

startHeartbeat()
// Live-state rows with no live call behind them (a failed stop) are ended and refunded.
setInterval(() => {
  reapOrphans().catch((error) => log.warn('orphan sweep failed', { error }))
}, 30_000).unref()
await app.listen({ port: config.port, host: '127.0.0.1' })
startMetricsServer(config.metricsPort)
setInterval(() => {
  setGauge('calls_active', lives.size)
  setGauge('ws_connections', peers.size)
}, 1000)
log.info('calls server listening', { port: config.port, metricsPort: config.metricsPort })

// A crash is logged with its cause and then the process exits, so the supervisor restarts it
// and boot recovery settles whatever was live. Silent half-alive servers are worse.
for (const evt of ['unhandledRejection', 'uncaughtException'] as const) {
  process.on(evt, (error) => {
    log.error(evt, { error })
    process.exit(1)
  })
}
const shutdown = (signal: string) => {
  log.info('shutting down', { signal })
  // Open WebSockets would keep the HTTP server from closing; end them and never wait long.
  wss.clients.forEach((c) => c.terminate())
  setTimeout(() => process.exit(0), 5000).unref()
  void app.close().finally(() => process.exit(0))
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
