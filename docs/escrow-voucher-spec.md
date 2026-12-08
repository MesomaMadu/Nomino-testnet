# Escrow and voucher spec

Status: this is the custom-escrow rail. It is built if the Nanopayments spike fails or is inconclusive (docs/payment-rail-decision.md). Keep it behind the `PaymentRail` interface either way.

## Escrow struct
- caller, callee, callId, voucherSigner (per-call session key), deposit (USDC), expiresAt, closed, reclaimRequestedAt.

## Functions
- `openEscrow(callId, callee, voucherSigner, deposit, expiresAt)` – caller funds USDC. expiresAt <= now + MAX_DURATION. Emits `EscrowOpened(escrowId, callId, caller, callee, voucherSigner, deposit, expiresAt)`.
- `settle(escrowId, cumulativeAmount, seq, sig)` – only callee. Verifies signature by voucherSigner over the EIP-712 Voucher. Requires cumulativeAmount <= deposit and escrow open. Pays callee cumulativeAmount, refunds remainder to caller, closes.
- `settleFor(escrowId, cumulativeAmount, seq, voucherSig, deadline, calleeSig)` – any submitter (relayer). Verifies the voucher as in `settle`, AND verifies `calleeSig` over `SettleAuth(bytes32 escrowId,uint256 cumulativeAmount,uint64 seq,uint64 deadline)` by the stored callee, and `block.timestamp <= deadline`. Payout and refund go to the stored callee and caller exactly as in `settle`. The submitter chooses nothing. Used when the callee has no gas.
- `requestReclaim(escrowId)` – only caller, only when block.timestamp >= expiresAt and escrow open. Sets reclaimRequestedAt.
- `finalizeReclaim(escrowId)` – only caller, only after reclaimRequestedAt + CHALLENGE_WINDOW, only if still open. Refunds full deposit.
- `topUp(escrowId, amount, newExpiresAt)` – see below.

## EIP-712
Domain: name "NominoEscrow", version "1", chainId, verifyingContract.
Types:
- `Voucher(bytes32 escrowId,uint256 cumulativeAmount,uint64 seq)` signed by voucherSigner.
- `SettleAuth(bytes32 escrowId,uint256 cumulativeAmount,uint64 seq,uint64 deadline)` signed by the callee.

## Why each guard exists
- escrowId + chainId + verifyingContract in the signature: stops replay of a voucher on another escrow/contract/chain.
- cumulativeAmount <= deposit: caller can never be charged more than they locked.
- Only the callee (or a callee-signed SettleAuth) can settle and payout goes to stored callee: nobody can submit an old, lower voucher on the callee's behalf.
- SettleAuth is bound to escrowId, amount, seq and a deadline, and an escrow closes on settle, so it cannot be replayed or used for a different amount.
- Two-step reclaim with challenge window: closes the race where the caller reclaims while the callee's final settle is pending.
- Session key: no wallet popup every tick; a leaked key can cost at most that call's deposit.
- callId in the event: the server can match a chain event to the right call.

## Callee verifies the escrow itself
Before audio, the callee client reads the escrow from its own RPC: callee is me, callId matches, escrow open, deposit >= minimum for the rate, expiresAt far enough away. voucherSigner is read from the chain, never accepted from a message. Mismatch -> failed_lock.

## Client duties
- Caller: generate session key in memory, open escrow with callId, sign voucher every TICK_MS, stop on hangup.
- Callee: verify the escrow, verify each voucher (seq up, amount >= rate * elapsed - grace, amount <= deposit), keep highest, settle on hangup (self-submit or sign a SettleAuth for the relayer), and on next launch settle any stored unsettled voucher before expiresAt.

## Mid-call top-up
`topUp(escrowId, amount, newExpiresAt)` – caller only, escrow open, no reclaim requested. deposit += amount. expiresAt may move later, never earlier, and never beyond the global cap. UI prompts the caller when remaining balance covers less than LOW_BALANCE_SECONDS.

## Units and rounding
- All amounts are integer base units of USDC at 6 decimals. Rate is stored as base units per second. 1 base unit/second is $0.00006/min, so representable rates are far finer than any realistic price.
- UI price entry is per minute. Convert to the nearest integer units/second and display the effective per-minute rate (e.g. $0.10/min -> 1667 units/s -> about $0.10002/min).
- Charge whole seconds only: cumulativeAmount = ratePerSecond * billableSeconds, rounded up to the next second. No fractions.

## Free seconds
billableSeconds = max(0, elapsedSeconds - freeSeconds). The callee client applies the same formula when verifying vouchers.

## Gas for the callee
Settlement costs gas, paid in USDC on Arc. A callee with a zero balance must still be able to settle. Options (decide after the spike; see 15-arc-chain.mdc for what Circle's docs say):
1. Relayer path (`settleFor`): works with Privy embedded EOA wallets. Rate-limit and meter relayer spend. The callee can always self-submit if they have gas.
2. Smart wallet + sponsored gas: Gas Station needs Circle SCA wallets, not Privy EOAs, and Arc testnet sponsorship has a daily cap.
3. Gateway rail: no custom settlement, no callee gas.
Keep submission behind a `SettlementSubmitter` interface.
