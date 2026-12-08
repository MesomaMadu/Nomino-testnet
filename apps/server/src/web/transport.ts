import type { FastifyInstance } from 'fastify'
import { config } from '../config.ts'
import { originOk, parseCookies, requestOrigin } from '../http/routes.ts'
import { consumeWsTicket, getSession } from '../auth/index.ts'
import { closeUser, connected, disconnected, queueMessage, type Peer } from './signaling.ts'

export function serveWeb(http: FastifyInstance, port = config.port, apiPrefix = '') {
  return Bun.serve({
    hostname: '127.0.0.1',
    port,
    maxRequestBodySize: 8192,
    async fetch(req, server) {
      const url = new URL(req.url)
      const path =
        apiPrefix && url.pathname.startsWith(apiPrefix + '/')
          ? url.pathname.slice(apiPrefix.length)
          : url.pathname
      const headers = Object.fromEntries(req.headers)
      const cookie = parseCookies(headers.cookie)[config.cookieName]
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !originOk(requestOrigin(headers)))
        return new Response(null, { status: 403 })
      if (path === '/ws' && req.headers.get('upgrade')?.toLowerCase() === 'websocket') {
        const protocol = req.headers.get('sec-websocket-protocol') ?? ''
        if (!protocol.startsWith('ticket.') || (headers.origin && !originOk(requestOrigin(headers))))
          return new Response(null, { status: 403 })
        const session = await getSession(cookie)
        const bound = await consumeWsTicket(protocol.slice(7))
        const [uid, device] = bound?.split('/') ?? []
        if (!session || uid !== session.userId || !device) return new Response(null, { status: 401 })
        const ok = server.upgrade(req, {
          headers: { 'Sec-WebSocket-Protocol': protocol },
          data: { uid, sid: cookie, device, lastSeen: Date.now(), window: Date.now(), count: 0 },
        })
        if (!ok) return new Response(null, { status: 400 })
        return
      }
      // The pre-v4 pre-ring-lock and plaintext-voucher APIs are deliberately unreachable.
      if (
        !path.startsWith('/web/') &&
        !/^\/usernames\/[a-z0-9_]{1,40}$/i.test(path) &&
        !['/auth/privy', '/auth/logout', '/me/wallet', '/me/username', '/turn-credentials', '/healthz'].includes(path)
      )
        return new Response(null, { status: 404 })
      const signingOut = path === '/auth/logout' ? await getSession(cookie) : null
      const result = await http.inject({
        method: req.method as 'GET' | 'POST' | 'PUT',
        url: path,
        headers,
        payload: ['POST', 'PUT'].includes(req.method) ? (await req.text()) || undefined : undefined,
        remoteAddress: server.requestIP(req)?.address ?? '127.0.0.1',
      })
      if (result.statusCode === 200 && signingOut) closeUser(signingOut.userId)
      const responseHeaders = new Headers()
      for (const [name, value] of Object.entries(result.headers)) {
        if (Array.isArray(value)) for (const item of value) responseHeaders.append(name, String(item))
        else if (value !== undefined) responseHeaders.set(name, String(value))
      }
      return new Response(result.statusCode === 204 ? null : result.body, {
        status: result.statusCode,
        headers: responseHeaders,
      })
    },
    websocket: {
      data: {} as Peer,
      maxPayloadLength: 16384,
      open(ws) {
        connected(ws)
      },
      close(ws) {
        disconnected(ws)
      },
      pong(ws) {
        void getSession(ws.data.sid)
          .then((s) => {
            if (s?.userId === ws.data.uid) ws.data.lastSeen = Date.now()
            else ws.close(4401)
          })
          .catch(() => ws.close(1011))
      },
      message(ws, raw) {
        const now = Date.now()
        if (now - ws.data.window >= 1000) {
          ws.data.window = now
          ws.data.count = 0
        }
        if (++ws.data.count > config.maxMessagesPerSecond || typeof raw !== 'string') {
          ws.close(1008)
          return
        }
        queueMessage(ws, raw)
      },
    },
  })
}
