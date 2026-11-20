import { isAddress, toHex, type Address } from 'viem'
import { getUsdc } from '@/onchain-facts'
import { ARC_TESTNET_CHAIN_ID } from '@shared/voucher'

export { MAX_BUDGET, MIN_BUDGET, MAX_DURATION_SECONDS, deriveSessionId, voucherTypedData } from '@shared/voucher'

export const CHAIN_ID = ARC_TESTNET_CHAIN_ID

const usdcFact = getUsdc(CHAIN_ID)
if (!usdcFact) throw new Error('USDC is missing for Arc Testnet in the onchain facts registry')
export const USDC_ADDRESS = usdcFact.address as Address

/** Set VITE_CALL_ESCROW_ADDRESS in .env once CallEscrow is deployed. */
const rawEscrow = import.meta.env.VITE_CALL_ESCROW_ADDRESS as string | undefined
export const ESCROW_ADDRESS: Address | undefined =
  rawEscrow && isAddress(rawEscrow) ? rawEscrow : undefined

export function randomSalt() {
  return toHex(crypto.getRandomValues(new Uint8Array(32)))
}
