import { encodeAbiParameters, keccak256, type Address, type Hex } from 'viem'

/**
 * Shared EIP-712 definitions and escrow constants (spec sections 5.2 and 6).
 * Amounts are integers in 6-decimal ERC-20 units (R5). Never floats.
 * The numeric constants mirror CallEscrow.sol and must change together with it.
 */

export const ARC_TESTNET_CHAIN_ID = 5042002

export const MIN_BUDGET = 1_000_000n
export const MAX_BUDGET = 50_000_000n
export const MAX_DURATION_SECONDS = 7200
export const GRACE_SECONDS = 3600

export const VOUCHER_TYPES = {
  Voucher: [
    { name: 'sessionId', type: 'bytes32' },
    { name: 'cumulativeAmount', type: 'uint256' },
  ],
} as const

export function voucherDomain(verifyingContract: Address) {
  return {
    name: 'CallEscrow',
    version: '1',
    chainId: ARC_TESTNET_CHAIN_ID,
    verifyingContract,
  } as const
}

/** Typed data for one cumulative voucher; the wallet shows these fields, never an opaque blob. */
export function voucherTypedData(escrow: Address, sessionId: Hex, cumulativeAmount: bigint) {
  return {
    domain: voucherDomain(escrow),
    types: VOUCHER_TYPES,
    primaryType: 'Voucher' as const,
    message: { sessionId, cumulativeAmount },
  }
}

/** Mirrors CallEscrow.openSession: id = keccak256(abi.encode(payer, salt)). */
export function deriveSessionId(payer: Address, salt: Hex): Hex {
  return keccak256(encodeAbiParameters([{ type: 'address' }, { type: 'bytes32' }], [payer, salt]))
}
