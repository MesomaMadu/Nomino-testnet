import { Queue } from 'bullmq'
import type { Address } from 'viem'
import { deriveSessionId } from '../../../../packages/shared/src/voucher.ts'
import { config } from '../config.ts'
import { queueConnection } from '../db/index.ts'
import { getCall } from './calls.ts'

/** Settlement runs asynchronously in the worker and never blocks the call path (R20). */

export const SETTLE_QUEUE = 'settle'

let queue: Queue | undefined
export function settleQueue(): Queue {
  queue ??= new Queue(SETTLE_QUEUE, { connection: queueConnection() })
  return queue
}

/** The job id is `settle-{sessionId}` (spec 8.7 writes `settle:{sessionId}`; BullMQ forbids a colon in ids). */
export const settleJobId = (sessionId: string) => `settle-${sessionId}`

/**
 * One job per session, so enqueueing twice is harmless (R18). The worker re-checks chain state
 * before every write, so a retried job never double-spends. The session id is derived from the
 * payer and salt, so even a call whose lock was never reported has a stable id.
 */
export async function enqueueSettle(callId: string): Promise<void> {
  const call = await getCall(callId)
  if (!call) return
  const sessionId = deriveSessionId(call.payerAddress as Address, call.salt)
  // A finished job (completed, or failed after its last attempt) is kept for inspection, and its
  // fixed id would make a new add a silent no-op. Remove it so a re-queued or reopened call
  // really runs again. A job that is waiting, delayed or running is left alone.
  const existing = await settleQueue().getJob(settleJobId(sessionId))
  if (existing && ((await existing.isFailed()) || (await existing.isCompleted()))) {
    await existing.remove().catch(() => undefined)
  }
  await settleQueue().add(
    'settle',
    { callId },
    {
      jobId: settleJobId(sessionId),
      attempts: config.settle.attempts,
      backoff: { type: 'custom' },
      removeOnComplete: 1000,
      removeOnFail: false,
    },
  )
}

export async function closeQueue() {
  await queue?.close()
}
