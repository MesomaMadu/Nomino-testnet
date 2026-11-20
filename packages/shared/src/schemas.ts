import { z } from 'zod'

/**
 * Strict WebSocket message schemas (spec 8.4, R17): unknown fields are rejected, sizes are
 * capped. Calls are created over HTTPS and ring only after the server has verified the
 * on-chain lock (R7), so there is deliberately no "start a call" message here.
 */

const callId = z.string().regex(/^[0-9a-f-]{36}$/)

const iceCandidate = z
  .object({
    candidate: z.string().max(512),
    sdpMid: z.string().max(32).nullable().optional(),
    sdpMLineIndex: z.number().int().min(0).max(16).nullable().optional(),
    usernameFragment: z.string().max(64).nullable().optional(),
  })
  .strict()

// The whole frame is capped at 4 KB by the socket, so SDP must leave room for the envelope.
const sdp = z.string().min(1).max(3000)

export const clientMessage = z.discriminatedUnion('t', [
  z.object({ t: z.literal('call.cancel'), callId }).strict(),
  z.object({ t: z.literal('call.accept'), callId }).strict(),
  z.object({ t: z.literal('call.decline'), callId }).strict(),
  z.object({ t: z.literal('call.end'), callId }).strict(),
  z.object({ t: z.literal('rtc.offer'), callId, sdp }).strict(),
  z.object({ t: z.literal('rtc.answer'), callId, sdp }).strict(),
  z.object({ t: z.literal('rtc.ice'), callId, candidate: iceCandidate }).strict(),
  z.object({ t: z.literal('media.connected'), callId }).strict(),
  z
    .object({
      t: z.literal('voucher'),
      callId,
      seq: z.number().int().min(1).max(1_000_000),
      // Amounts travel as decimal strings: integers in 6-decimal units, never floats (R5).
      cumulative: z.string().regex(/^(0|[1-9][0-9]{0,77})$/),
      sig: z.string().regex(/^0x[0-9a-fA-F]{130}$/),
    })
    .strict(),
])

export type ClientMessage = z.infer<typeof clientMessage>

/** Call states (spec 8.5). The five on the right are reasons a call stops before or instead of ACTIVE. */
export const CALL_STATES = [
  'CREATED',
  'AWAITING_LOCK',
  'RINGING',
  'CONNECTING',
  'ACTIVE',
  'ENDING',
  'DECLINED',
  'MISSED',
  'CANCELLED',
  'FAILED',
  'EXPIRED',
  'SETTLING',
  'SETTLED',
] as const
export type CallStateName = (typeof CALL_STATES)[number]
