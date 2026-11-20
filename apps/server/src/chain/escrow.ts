import { parseEventLogs, type Address, type Hex } from 'viem'
import { callEscrowAbi } from '../../../../src/abi/callEscrow.ts'
import { deriveSessionId } from '../../../../packages/shared/src/voucher.ts'
import { config } from '../config.ts'
import { chainClient } from './client.ts'
import type { Call } from '../ledger/calls.ts'

/** Reads and verification against the escrow contract. Chain data only; never a client claim (R7). */

export function escrowAddress(): Address {
  const a = config.escrowAddress
  if (!a) throw new Error('VITE_CALL_ESCROW_ADDRESS is not set; the escrow is not deployed')
  return a
}

export interface OnchainSession {
  payer: Address
  payee: Address
  budget: bigint
  claimed: bigint
  expiry: number
  closed: boolean
}

export async function readSession(id: Hex): Promise<OnchainSession | null> {
  const [payer, payee, budget, claimed, expiry, closed] = await chainClient().readContract({
    address: escrowAddress(),
    abi: callEscrowAbi,
    functionName: 'sessions',
    args: [id],
  })
  if (payer === '0x0000000000000000000000000000000000000000') return null
  return { payer, payee, budget, claimed, expiry: Number(expiry), closed }
}

export async function settlerOf(payee: Address): Promise<Address> {
  const s = await chainClient().readContract({
    address: escrowAddress(),
    abi: callEscrowAbi,
    functionName: 'settlerOf',
    args: [payee],
  })
  return s.toLowerCase() as Address
}

/** True when the payee has registered the platform settler (spec step 0). */
export async function calleeReady(payee: string, opts: { maxAgeMs?: number } = {}): Promise<boolean> {
  if (!config.escrowAddress || !config.settlerAddress) return false
  // Screens that poll (the profile card) may accept a short-lived answer; anything that
  // creates a call or switches availability on always asks the chain.
  const cached = readyCache.get(payee)
  if (opts.maxAgeMs && cached && Date.now() - cached.at < opts.maxAgeMs) return cached.ready
  const ready = (await settlerOf(payee as Address)) === config.settlerAddress
  readyCache.set(payee, { ready, at: Date.now() })
  return ready
}
const readyCache = new Map<string, { ready: boolean; at: number }>()

export type LockResult = { ok: true; sessionId: Hex } | { ok: false; reason: string }

/**
 * Spec step 4: fetch the receipt; require success, `to` is the escrow, and a SessionOpened
 * event whose id, payer, payee, budget and expiry all match the stored terms. Then confirm
 * the session exists on chain in the same state. One confirmation is enough (deterministic finality).
 */
export async function verifyLock(call: Call, txHash: Hex): Promise<LockResult> {
  const escrow = escrowAddress()
  const client = chainClient()
  let receipt
  try {
    receipt = await client.waitForTransactionReceipt({ hash: txHash, confirmations: 1, timeout: 45_000 })
  } catch {
    return { ok: false, reason: 'receipt_unavailable' }
  }
  if (receipt.status !== 'success') return { ok: false, reason: 'tx_reverted' }
  if (!receipt.to || receipt.to.toLowerCase() !== escrow.toLowerCase()) return { ok: false, reason: 'wrong_target' }
  if (receipt.from.toLowerCase() !== call.payerAddress) return { ok: false, reason: 'wrong_sender' }

  const expectedId = deriveSessionId(call.payerAddress as Address, call.salt)
  const events = parseEventLogs({ abi: callEscrowAbi, logs: receipt.logs, eventName: 'SessionOpened' }).filter(
    (l) => l.address.toLowerCase() === escrow.toLowerCase(),
  )
  const match = events.find((e) => e.args.id === expectedId)
  if (!match) return { ok: false, reason: 'no_matching_event' }
  const a = match.args
  if (
    a.payer.toLowerCase() !== call.payerAddress ||
    a.payee.toLowerCase() !== call.payeeAddress ||
    a.budget !== call.budget ||
    Number(a.expiry) !== call.chainExpiry
  ) {
    return { ok: false, reason: 'terms_mismatch' }
  }

  const onchain = await readSession(expectedId)
  if (!onchain || onchain.closed || onchain.budget !== call.budget || onchain.expiry !== call.chainExpiry) {
    return { ok: false, reason: 'session_state_mismatch' }
  }
  return { ok: true, sessionId: expectedId }
}
