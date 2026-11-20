import { hexToBigInt, recoverTypedDataAddress, type Address, type Hex } from 'viem'
import { voucherTypedData } from '../../../../packages/shared/src/voucher.ts'

/** Voucher maths and the local signature check (spec 6.4 steps 3 and 4). No network calls. */

/** Decimal integer strings only: no signs, no leading zeros, no floats (R5). */
export const AMOUNT_PATTERN = /^(0|[1-9][0-9]{0,77})$/

/** Cumulative amount owed once block `seq` (1-based) has been paid for. Integers only (R5). */
export function blockAmount(ratePerSecond: bigint, tickSeconds: number, seq: number): bigint {
  return ratePerSecond * BigInt(tickSeconds) * BigInt(seq)
}

// secp256k1 group order / 2. The contract's ECDSA library rejects higher s values, so a
// signature that merely recovers locally could still fail to pay out on chain.
const HALF_N = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0n

/** A 65-byte signature the escrow contract will also accept: canonical low-s, v of 27 or 28. */
export function isCanonicalSignature(signature: Hex): boolean {
  if (signature.length !== 132) return false
  const s = hexToBigInt(`0x${signature.slice(66, 130)}`)
  const v = parseInt(signature.slice(130, 132), 16)
  return s > 0n && s <= HALF_N && (v === 27 || v === 28)
}

/** Recovers the signer of a voucher. Returns null for anything malformed. */
export async function recoverVoucherSigner(
  escrow: Address,
  sessionId: Hex,
  cumulativeAmount: bigint,
  signature: Hex,
): Promise<Address | null> {
  if (!isCanonicalSignature(signature)) return null
  try {
    const typed = voucherTypedData(escrow, sessionId, cumulativeAmount)
    const signer = await recoverTypedDataAddress({ ...typed, signature })
    return signer.toLowerCase() as Address
  } catch {
    return null
  }
}
