import { WebSocket } from 'ws'
import type { Hex } from 'viem'
import { config } from '../config.ts'
import { kv } from '../db/index.ts'
import type { CallState } from '../ledger/calls.ts'

/** In-memory registry of connected wallets and live calls (single server instance, spec 8.1). */

export interface Peer {
  address: string
  userId: string
  ws: WebSocket
  lastPong: number
  windowStart: number
  windowCount: number
  strikes: number
  /** Wall-clock end of the session this socket was opened with (absolute expiry). */
  sessionExpiresAt: number
}

export interface Live {
  id: string
  payer: string
  payee: string
  payerId: string
  payeeId: string
  payerHandle: string | null
  payeeHandle: string | null
  state: CallState
  rate: bigint
  budget: bigint
  expiry: number
  sessionId: Hex | null
  tick: number
  media: Set<string>
  /** Monotonic clock reading when both sides were connected: the only source of duration (R6). */
  connectedMono?: number
  connectedWall?: number
  /** The block currently asked for (spec 8.6: tick {seq, due}). */
  outstanding?: { seq: number; cumulative: bigint; at: number }
  /** Consecutive blocks whose voucher missed its deadline. */
  missed: number
  blocksPaid: number
  highest: bigint
  ending: boolean
  iceCount: Record<string, number>
  timers: {
    lock?: ReturnType<typeof setTimeout>
    ring?: ReturnType<typeof setTimeout>
    connect?: ReturnType<typeof setTimeout>
    deadline?: ReturnType<typeof setTimeout>
    bill?: ReturnType<typeof setTimeout>
  }
}

export const peers = new Map<string, Peer>()
export const lives = new Map<string, Live>()
/** Callee address -> call id, set while a call is ringing or connected on their side. */
export const busyCallee = new Map<string, string>()
/** Address -> call id for routing WebSocket messages of a wallet to its call. */
export const callOf = new Map<string, string>()

export function send(address: string, payload: Record<string, unknown>) {
  const peer = peers.get(address)
  if (!peer || peer.ws.readyState !== WebSocket.OPEN) return
  // Backpressure: a client that cannot keep up is dropped rather than buffered without limit.
  if (peer.ws.bufferedAmount > config.maxBufferedBytes) {
    peer.ws.close(4009, 'backpressure')
    return
  }
  peer.ws.send(JSON.stringify(payload))
}

/** Seconds since both sides connected, from the server's monotonic clock. */
export function seconds(live: Live): number {
  return live.connectedMono === undefined ? 0 : Math.floor((performance.now() - live.connectedMono) / 1000)
}

export function clearTimers(live: Live) {
  clearTimeout(live.timers.lock)
  clearTimeout(live.timers.ring)
  clearTimeout(live.timers.connect)
  clearTimeout(live.timers.deadline)
  clearTimeout(live.timers.bill)
  live.timers = {}
}

/** Mirrors live state to call:{id} in Redis (TTL'd) so it can be inspected while the call runs. */
export async function mirror(live: Live) {
  const key = `call:${live.id}`
  await kv()
    .multi()
    .hset(key, {
      state: live.state,
      payer: live.payer,
      payee: live.payee,
      blocksPaid: String(live.blocksPaid),
      highest: live.highest.toString(),
      missed: String(live.missed),
      outstandingSeq: live.outstanding ? String(live.outstanding.seq) : '',
    })
    .expire(key, 6 * 60 * 60)
    .exec()
}
