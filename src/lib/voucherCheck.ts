/**
 * The caller's app checks every voucher request before signing (spec step 7): it must be the
 * next block in order, equal to rate x block length x sequence exactly, within the locked
 * budget, and no further ahead than the block currently being talked through. The wallet
 * therefore never signs more than the server could legitimately ask for.
 */
export interface VoucherTerms {
  ratePerSecond: bigint
  blockSeconds: number
  budget: bigint
}

/** Network and scheduling slack when comparing the call clock with the server's schedule. */
const SLACK_SECONDS = 2

export function checkVoucherRequest(
  terms: VoucherTerms,
  req: { seq: number; due: string },
  state: { lastPaidSeq: number; elapsedSeconds: number },
): string | null {
  // A missed block may be caught up by a later cumulative voucher, so only forward moves are allowed.
  if (req.seq <= state.lastPaidSeq) return 'request for a block already paid'
  if (!/^(0|[1-9][0-9]{0,77})$/.test(req.due)) return 'malformed amount'
  const amount = BigInt(req.due)
  const expected = terms.ratePerSecond * BigInt(terms.blockSeconds) * BigInt(req.seq)
  if (amount !== expected) return 'amount does not match the agreed rate'
  if (amount > terms.budget) return 'amount exceeds the locked budget'
  // Block `seq` is asked for when block seq-1 ends, i.e. (seq-1) x TICK seconds into the call.
  if (state.elapsedSeconds + SLACK_SECONDS < (req.seq - 1) * terms.blockSeconds) {
    return 'request is ahead of the call clock'
  }
  return null
}
