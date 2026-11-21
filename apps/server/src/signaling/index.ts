import { log } from '../log.ts'
import { inc } from '../metrics.ts'
import { WebSocket } from 'ws'
import { config } from '../config.ts'
import { clientMessage, type ClientMessage } from '../../../../packages/shared/src/schemas.ts'
import * as calls from './calls.ts'
import { lives, peers, send, type Live, type Peer } from './rooms.ts'
import type { WalletSession } from '../auth/index.ts'

/**
 * WebSocket protocol (spec 8.4). Every message is validated against a strict schema (R17)
 * and re-authorised against the call it names: the sender must be a participant (R4).
 * Signaling is relayed to the other participant only. Calls are never started from here (R7).
 */

const MAX_STRIKES = 5

function fail(peer: Peer, code: string) {
  send(peer.address, { t: 'error', code })
}

/** Finds the live call a message refers to and checks the sender belongs to it (R4). */
function authorise(peer: Peer, callId: string): Live | null {
  const live = lives.get(callId)
  if (!live || (live.payer !== peer.address && live.payee !== peer.address)) {
    fail(peer, 'not-a-participant')
    return null
  }
  return live
}

async function handle(peer: Peer, msg: ClientMessage) {
  const live = authorise(peer, msg.callId)
  if (!live) return
  const isPayer = live.payer === peer.address
  const other = isPayer ? live.payee : live.payer
  const result = async (p: Promise<string | null>) => {
    const err = await p
    if (err) fail(peer, err)
  }

  switch (msg.t) {
    case 'call.accept':
      return result(calls.accept(peer.address, live))
    case 'call.decline':
      return result(calls.decline(peer.address, live))
    case 'call.cancel':
      return result(calls.cancel(peer.address, live))
    case 'call.end':
      return result(calls.end(live))
    case 'media.connected':
      return result(calls.mediaConnected(peer.address, live))
    case 'voucher':
      return result(calls.voucher(peer.address, live, msg))
    case 'rtc.offer':
    case 'rtc.answer': {
      if (live.state !== 'CONNECTING' && live.state !== 'ACTIVE') return fail(peer, 'invalid-state')
      // The caller makes the offer, the callee the answer; nobody else may send either.
      if ((msg.t === 'rtc.offer') !== isPayer) return fail(peer, 'invalid-state')
      return send(other, { t: msg.t, callId: live.id, sdp: msg.sdp })
    }
    case 'rtc.ice': {
      if (live.state !== 'CONNECTING' && live.state !== 'ACTIVE') return fail(peer, 'invalid-state')
      const used = (live.iceCount[peer.address] ?? 0) + 1
      if (used > config.maxIcePerCall) return fail(peer, 'too-many-candidates')
      live.iceCount[peer.address] = used
      return send(other, { t: 'rtc.ice', callId: live.id, candidate: msg.candidate })
    }
  }
}

export function attach(ws: WebSocket, session: WalletSession) {
  const address = session.address
  const previous = peers.get(address)
  if (previous) {
    peers.delete(address)
    void calls.onPeerGone(address).catch((error) => log.error('peer cleanup failed', { error }))
    previous.ws.close(4001, 'replaced')
  }

  const peer: Peer = {
    address,
    userId: session.userId,
    ws,
    lastPong: Date.now(),
    windowStart: Date.now(),
    windowCount: 0,
    strikes: 0,
    sessionExpiresAt: session.createdAt + config.sessionAbsoluteSeconds * 1000,
  }
  peers.set(address, peer)

  ws.on('pong', () => {
    peer.lastPong = Date.now()
  })

  ws.on('message', (data, isBinary) => {
    const now = Date.now()
    if (now - peer.windowStart >= 1000) {
      peer.windowStart = now
      peer.windowCount = 0
    }
    // Over the per-connection message rate: the socket is closed.
    if (++peer.windowCount > config.maxMessagesPerSecond) return ws.close(4008, 'rate-limited')
    if (isBinary) return ws.close(4003, 'binary-not-allowed')

    let parsed: unknown
    try {
      parsed = JSON.parse((data as Buffer).toString('utf8'))
    } catch {
      parsed = null
    }
    const result = clientMessage.safeParse(parsed)
    if (!result.success) {
      if (++peer.strikes >= MAX_STRIKES) return ws.close(4003, 'too-many-bad-messages')
      return fail(peer, 'bad-request')
    }
    void handle(peer, result.data).catch(() => fail(peer, 'internal'))
  })

  ws.on('close', (code) => {
    // Drops the server caused (limits, heartbeat, backpressure) are counted by reason.
    const reasons: Record<number, string> = { 1009: 'frame_too_large', 4003: 'bad_message', 4008: 'rate_limited', 4009: 'backpressure', 4001: 'replaced' }
    if (reasons[code]) inc('ws_drops_total', { reason: reasons[code] })
    if (peers.get(address) !== peer) return
    peers.delete(address)
    void calls.onPeerGone(address).catch((error) => log.error('peer cleanup failed', { error }))
  })

  ws.on('error', () => ws.terminate())
}

/** Pings every 5 s; a socket with no pong within 15 s is closed, which ends its call. */
export function startHeartbeat() {
  return setInterval(() => {
    const now = Date.now()
    for (const peer of peers.values()) {
      // A session that has reached its absolute lifetime no longer authorises an open socket.
      if (now > peer.sessionExpiresAt) {
        peer.ws.close(4401, 'session-expired')
        continue
      }
      if (now - peer.lastPong > config.heartbeatTimeoutMs) {
        inc('ws_drops_total', { reason: 'heartbeat' })
        peer.ws.terminate()
        continue
      }
      peer.ws.ping()
    }
  }, config.heartbeatMs)
}

/** Sign-out: the wallet's open socket closes with it, so a stolen tab cannot keep acting. */
export function closeSocketFor(address: string) {
  const ws = peers.get(address)?.ws
  if (!ws) return
  ws.close(4401, 'signed-out')
  // A polite close waits for the other side; make sure the socket really goes.
  setTimeout(() => ws.terminate(), 2000).unref()
}
