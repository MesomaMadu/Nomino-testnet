import { BaseError, ContractFunctionRevertedError, createWalletClient, parseEventLogs, parseGwei, type Account, type Address, type Hex } from 'viem'
import { arcTestnet } from 'viem/chains'
import { callEscrowAbi } from '../../../src/abi/callEscrow.ts'
import { Amount, formatUsdc, gasTokenToUsdc } from '../../../src/onchain-money.ts'
import { ARC_TESTNET_CHAIN_ID, deriveSessionId } from '../../../packages/shared/src/voucher.ts'
import { chainClient, chainTransport } from '../../server/src/chain/client.ts'
import { escrowAddress, readSession } from '../../server/src/chain/escrow.ts'
import { config } from '../../server/src/config.ts'
import { STOPPED_STATES, getCall, logEvent, setTx, transition } from '../../server/src/ledger/calls.ts'
import { alert, log } from '../../server/src/log.ts'

/**
 * Settlement pipeline (spec 8.7), worker only (R20):
 *   1. read the highest voucher from the database (authoritative);
 *   2. if it is above zero: simulate claim, send, wait for one confirmation, verify Claimed, record claim_tx;
 *   3. simulate finalize, send, confirm, verify Finalized, record finalize_tx;
 *   4. mark SETTLED.
 * Claim always precedes finalize (spec 5.8). Before each step the contract state (claimed, closed)
 * is read and a finished step is skipped, so a retried job is harmless (R18). All writes come from
 * one settler account at queue concurrency 1, so nonces cannot collide.
 */

const MIN_FEE = parseGwei('20') // R19 floor

/** A failure that retrying quickly will not fix (a contract revert); retried slowly and alerted at once. */
export class PermanentSettleError extends Error {
  readonly reason: string
  constructor(reason: string, message: string) {
    super(message)
    this.name = 'PermanentSettleError'
    this.reason = reason
  }
}

/** Walks the error chain for a decoded contract revert name; anything else is treated as transient. */
export function classify(e: unknown): { kind: 'permanent' | 'transient'; name: string } {
  if (e instanceof PermanentSettleError) return { kind: 'permanent', name: e.reason }
  if (e instanceof BaseError) {
    const reverted = e.walk((x) => x instanceof ContractFunctionRevertedError)
    if (reverted instanceof ContractFunctionRevertedError) {
      return { kind: 'permanent', name: reverted.data?.errorName ?? reverted.reason ?? 'revert' }
    }
  }
  return { kind: 'transient', name: e instanceof Error ? e.name : 'unknown' }
}

/** maxFeePerGas = max(current estimate, 20 Gwei); maxPriorityFeePerGas = 0 (spec 8.7, R19). */
async function fees() {
  const est = await chainClient().estimateFeesPerGas().catch(() => null)
  const maxFeePerGas = est?.maxFeePerGas && est.maxFeePerGas > MIN_FEE ? est.maxFeePerGas : MIN_FEE
  return { maxFeePerGas, maxPriorityFeePerGas: 0n }
}

/** Gas limit = estimate + 20 percent. */
const withMargin = (gas: bigint) => gas + (gas * config.settle.gasMarginPercent) / 100n

/** A call always passes through SETTLING before SETTLED, even when it is settled from a stopped state. */
export async function finish(callId: string, event: { type: string; data?: Record<string, unknown> }) {
  await transition(callId, STOPPED_STATES, 'SETTLING')
  await transition(callId, ['SETTLING'], 'SETTLED', {}, event)
}

export function makeSettler(account: Account) {
  const wallet = createWalletClient({ account, chain: arcTestnet, transport: chainTransport() })

  async function send(functionName: 'claim' | 'finalize', args: readonly unknown[], id: Hex) {
    const params = { account, address: escrowAddress(), abi: callEscrowAbi, functionName, args } as never
    // Simulate first: a reverted transaction still burns gas (spec 2.3).
    const { request } = await chainClient().simulateContract(params)
    const gas = withMargin(await chainClient().estimateContractGas(params))
    const hash = await wallet.writeContract({ ...(request as object), gas, ...(await fees()) } as never)
    const receipt = await chainClient().waitForTransactionReceipt({ hash, confirmations: 1, timeout: 60_000 })
    if (receipt.status !== 'success') throw new Error(`${functionName} reverted`)

    // Verify the contract's own event, not just the receipt status.
    const events = parseEventLogs({ abi: callEscrowAbi, logs: receipt.logs, eventName: functionName === 'claim' ? 'Claimed' : 'Finalized' })
    const mine = events.filter((ev) => ev.address.toLowerCase() === escrowAddress().toLowerCase() && (ev.args as { id: Hex }).id === id)
    if (mine.length !== 1) throw new PermanentSettleError('event_missing', `${functionName} confirmed without its ${functionName === 'claim' ? 'Claimed' : 'Finalized'} event`)

    // Gas figures from receipts are 18-decimal; they are converted to 6 decimals only for display (R5).
    const cost = receipt.gasUsed * receipt.effectiveGasPrice
    const costUsdc = formatUsdc(gasTokenToUsdc(ARC_TESTNET_CHAIN_ID, Amount.fromRaw(cost, 18)).raw)
    return { hash, gasUsed: receipt.gasUsed.toString(), gasLimit: gas.toString(), costUsdc, args: mine[0].args as unknown as Record<string, bigint> }
  }

  return async function settle(callId: string): Promise<'settled' | 'skipped'> {
    const call = await getCall(callId)
    if (!call || call.state === 'SETTLED') return 'skipped'

    // The session id is derived, not trusted from the column: a lock whose report was lost
    // (client crash, receipt timeout) must still be refunded.
    const id: Hex = deriveSessionId(call.payerAddress as Address, call.salt)
    let onchain = await readSession(id)

    if (!onchain) {
      await finish(callId, { type: 'settled', data: { note: 'no_session' } })
      return 'settled'
    }

    if (!onchain.closed) {
      // Step 2: claim the highest voucher (skipped when nothing is owed or it is already claimed).
      if (call.highestCumulative > 0n && call.highestCumulative > onchain.claimed && call.highestVoucherSig) {
        try {
          const r = await send('claim', [id, call.highestCumulative, call.highestVoucherSig], id)
          if (r.args.cumulative !== call.highestCumulative) {
            throw new PermanentSettleError('claimed_mismatch', 'Claimed event reports a different cumulative amount')
          }
          await setTx(callId, 'claim_tx', r.hash)
          await logEvent(callId, 'claimed', { tx: r.hash, cumulative: call.highestCumulative.toString(), gasUsed: r.gasUsed, gasLimit: r.gasLimit, costUsdc: r.costUsdc })
          log.info('claim confirmed', { callId, tx: r.hash, gasUsed: r.gasUsed, costUsdc: r.costUsdc })
        } catch (e) {
          const c = classify(e)
          if (c.name === 'ClaimWindowExpired') {
            // Claiming is no longer possible: the payee cannot be paid from here. Say so loudly, then refund the payer.
            alert('claim_window_missed', { callId, cumulative: call.highestCumulative.toString() })
            await logEvent(callId, 'claim_window_missed', { cumulative: call.highestCumulative.toString() })
          } else if (((await readSession(id))?.claimed ?? 0n) >= call.highestCumulative) {
            // Someone else (the callee) already claimed it: nothing to do.
          } else {
            throw e
          }
        }
        onchain = (await readSession(id)) ?? onchain
      }

      // Step 3: finalize (re-read first; the claim or the payee may already have closed it).
      const fresh = await readSession(id)
      if (fresh && !fresh.closed) {
        const r = await send('finalize', [id], id)
        await setTx(callId, 'finalize_tx', r.hash)
        await logEvent(callId, 'finalized', { tx: r.hash, refund: r.args.refund?.toString(), gasUsed: r.gasUsed, gasLimit: r.gasLimit, costUsdc: r.costUsdc })
        log.info('finalize confirmed', { callId, tx: r.hash, gasUsed: r.gasUsed, costUsdc: r.costUsdc })
      }
    }

    // Step 4.
    await finish(callId, { type: 'settled' })
    return 'settled'
  }
}
