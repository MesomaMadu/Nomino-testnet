import { Worker, type Job } from 'bullmq'
import { privateKeyToAccount } from 'viem/accounts'
import { assertArcTestnet } from '../../server/src/chain/client.ts'
import { config } from '../../server/src/config.ts'
import { closeAll, migrate, queueConnection } from '../../server/src/db/index.ts'
import { STOPPED_STATES, transition, unsettledCalls } from '../../server/src/ledger/calls.ts'
import { SETTLE_QUEUE, enqueueSettle } from '../../server/src/ledger/queue.ts'
import { alert, log, setComponent } from '../../server/src/log.ts'
import { inc, startMetricsServer } from '../../server/src/metrics.ts'
import { indexOnce } from './indexer.ts'
import { checkOverdue, checkQueue, checkSettlerBalance, reconcile } from './ops.ts'
import { PermanentSettleError, classify, makeSettler } from './settle.ts'

/**
 * Settlement worker (spec 8.7). The settler key is read from SETTLER_PRIVATE_KEY and is never
 * logged. It differs from every other key and the wallet holds only gas funds (R21, spec 5.8).
 * Also runs the event indexer, the operations checks and the reconciliation job (spec 8.8, 8.11).
 */

setComponent('worker')

const key = process.env.SETTLER_PRIVATE_KEY
if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
  log.error('SETTLER_PRIVATE_KEY is missing or malformed; the worker cannot sign settlements.')
  process.exit(1)
}
const account = privateKeyToAccount(key as `0x${string}`)
if (config.settlerAddress && config.settlerAddress !== account.address.toLowerCase()) {
  log.error('SETTLER_ADDRESS does not match SETTLER_PRIVATE_KEY; refusing to start.')
  process.exit(1)
}

await migrate()
await assertArcTestnet()
const settle = makeSettler(account)
const metricsServer = startMetricsServer(config.workerMetricsPort)

/** Exponential from the base delay, capped. A contract revert waits the full cap: retrying fast will not help. */
function backoff(attemptsMade: number, _type: string | undefined, err: Error | undefined): number {
  if (err instanceof PermanentSettleError || (err && classify(err).kind === 'permanent')) return config.settle.backoffMaxMs
  return Math.min(config.settle.backoffBaseMs * 2 ** Math.max(0, attemptsMade - 1), config.settle.backoffMaxMs)
}

// concurrency 1: every chain write comes from the one settler account, so nonces never collide.
const worker = new Worker<{ callId: string }>(
  SETTLE_QUEUE,
  async (job: Job<{ callId: string }>) => {
    const result = await settle(job.data.callId)
    log.info('settlement job done', { callId: job.data.callId, result })
  },
  { connection: queueConnection(), concurrency: 1, settings: { backoffStrategy: backoff } },
)

worker.on('failed', (job, err) => {
  const c = classify(err)
  const attempts = job?.attemptsMade ?? 0
  inc('settle_failures_total', { kind: c.kind })
  log.warn('settlement attempt failed', { callId: job?.data.callId, attempt: attempts, kind: c.kind, name: c.name, error: err })
  // A revert is escalated immediately; anything else after a few attempts.
  if (c.kind === 'permanent' || attempts >= config.settle.alertAfterAttempts) {
    alert('settlement_failing', { callId: job?.data.callId, attempt: attempts, kind: c.kind, name: c.name })
  }
})

// Anything left unsettled by an earlier crash is picked up again (job ids dedupe, R18). One bad row
// must never stop the others, or keep the worker from starting.
async function requeue(call: { id: string }) {
  await enqueueSettle(call.id).catch((error) => log.error('could not queue settlement', { callId: call.id, error }))
}
for (const call of await unsettledCalls()) await requeue(call)

// Polling loops. Each one logs its own failures and keeps going; none blocks settlement.
const every = (ms: number, name: string, fn: () => Promise<unknown>) => {
  // A pass that is still running when the next tick fires is skipped, so two passes never
  // overlap (they would read the same cursor and race on the same rows).
  let running = false
  const run = async () => {
    if (running) return
    running = true
    try {
      await fn()
    } catch (e) {
      log.warn(`${name} failed`, { error: e })
    } finally {
      running = false
    }
  }
  void run()
  return setInterval(() => void run(), ms)
}
/**
 * Safety net for a call that stopped but never got its settlement job (a database or Redis error
 * at the wrong moment) or whose job gave up: it is queued again. Jobs are keyed by session id, so
 * re-queueing a healthy one changes nothing.
 */
async function sweepUnsettled() {
  for (const call of await unsettledCalls()) {
    if (STOPPED_STATES.includes(call.state)) await transition(call.id, [call.state], 'SETTLING').catch(() => false)
    await requeue(call)
  }
}

const timers = [
  every(config.opsIntervalMs, 'balance check', () => checkSettlerBalance(account.address)),
  every(config.opsIntervalMs, 'queue check', checkQueue),
  every(config.sweepIntervalMs, 'settlement sweep', sweepUnsettled),
]
// Everything that reads the escrow waits until the escrow is deployed and configured.
if (config.escrowAddress) {
  timers.push(
    every(config.indexer.pollMs, 'indexer', indexOnce),
    every(config.opsIntervalMs, 'overdue check', checkOverdue),
    every(config.reconcileIntervalMs, 'reconciliation', reconcile),
  )
} else {
  log.warn('escrow address is not configured: indexer, reconciliation and expiry checks are idle until VITE_CALL_ESCROW_ADDRESS is set')
}

log.info('settlement worker running', { settler: account.address, metricsPort: config.workerMetricsPort })

const stop = async () => {
  timers.forEach(clearInterval)
  metricsServer.close()
  await worker.close()
  await closeAll()
  process.exit(0)
}
process.on('SIGINT', () => void stop())
process.on('SIGTERM', () => void stop())

for (const evt of ['unhandledRejection', 'uncaughtException'] as const) {
  process.on(evt, (error) => {
    log.error(evt, { error })
    process.exit(1)
  })
}
