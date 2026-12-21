import { z } from 'zod'

const simpleMsg = z
  .object({
    t: z.enum(['call:delivered', 'call:answer', 'call:decline', 'call:cancel', 'media:ready', 'rtc:config']),
    callId: z.uuid(),
  })
  .strict()

export const signalMessage = z.union([
  simpleMsg,
  z.object({ t: z.literal('media:health'), callId: z.uuid(),
    sentPackets: z.int().nonnegative().optional(),
    receivedPackets: z.int().nonnegative().optional(),
    muted: z.boolean().optional(),
    status: z.enum(['healthy','degraded','reconnecting','interrupted']) }).strict(),
  z.object({ t: z.literal('rtc:restart'), callId: z.uuid() }).strict(),
  z
    .object({
      t: z.literal('rtc:stats'),
      callId: z.uuid(),
      relay: z.boolean(),
      sent: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
      received: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
      rttMs: z.number().min(0).max(60000).nullable(),
      jitterMs: z.number().min(0).max(60000).nullable(),
      packetsLost: z.int().optional(),
      packetsReceived: z.int().nonnegative().optional(),
      concealedSamples: z.int().nonnegative().optional(),
      totalSamplesReceived: z.int().nonnegative().optional(),
    })
    .strict(),
  z.object({ t: z.literal('call:invite'), callId: z.uuid(), to: z.string().max(40),
    lab: z.object({budget:z.int().min(100000).max(50000000), rate:z.int().min(1).max(1000000)}).strict().optional() }).strict(),
  z
    .object({
      t: z.literal('call:end'),
      callId: z.uuid(),
      reason: z.enum(['network', 'completed', 'missed_vouchers', 'failed_lock']),
    })
    .strict(),
  z.object({ t: z.enum(['rtc:offer', 'rtc:answer']), callId: z.uuid(), sdp: z.string().max(32768) }).strict(),
  z
    .object({
      t: z.literal('rtc:ice'),
      callId: z.uuid(),
      candidate: z.object({
        candidate: z.string().max(2048),
        sdpMid: z.string().nullable().optional(),
        sdpMLineIndex: z.number().int().nullable().optional(),
        usernameFragment: z.string().nullable().optional(),
      }),
    })
    .strict(),
])

