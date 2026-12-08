# Payment rail decision: own escrow vs Circle Gateway Nanopayments

Facts below come from Circle developer docs and release notes, checked 2026-11-23. Re-check before relying on them.

## What is verified
- Nanopayments (Circle Gateway): the buyer deposits USDC into a Gateway Wallet contract once (one onchain tx), then signs EIP-3009 `TransferWithAuthorization` messages off-chain, with no gas. Circle names pay-per-second as a target use. Reference code: circlefin/arc-nanopayments.
- Gateway supports Arc testnet (release notes, Oct 2025). Circle Paymaster supports Arc testnet too.
- `/v1/x402/verify` does NOT guarantee settlement: balance and nonce checks only happen at settle time.
- `/v1/x402/settle` verifies the authorization, LOCKS the buyer's funds, credits the seller's pending balance and queues the transfer for batch settlement. The seller can serve immediately, no gas for either side.
- Batches are committed periodically; sellers (and buyers) can withdraw Gateway balance to any supported chain. Same-chain withdrawals are described as instant, cross-chain as near instant.
- The SDK describes settle as the recommended production call: low latency and guaranteed settlement.

- Payments as small as $0.000001 USDC are supported, gas-free (Circle Nanopayments pages). A 3-unit tick at the default rate is above that floor. Circle also describes Nanopayments as permissionless: any Gateway user can use it. Circle says it is live on mainnet.
- Wording caution: Circle's marketing page calls the submit step "verify" and says it deducts the balance, while the API reference says verify does not guarantee settlement and settle locks funds. Treat settle as the locking call and confirm in the spike.

## Question 1 is answered
Old question: when Gateway accepts an authorization, is the buyer's balance reserved? Answer: yes, at SETTLE time, not at verify time. So the callee is protected only if every tick goes through settle (not verify-only). Per-tick settlement makes callee exposure about one tick, and the callee needs no gas.

## What is still unknown (spike answers these)
2. Can settle be called every TICK_MS from this flow (WebRTC call, callee device) with acceptable latency and no throttling? Who is the "seller" caller: the callee client, or the Nomino server? If the server submits, it sees the authorizations, which conflicts with "server never sees voucher plaintext". Decide and document.
3. When does a seller's pending balance become withdrawable (batch cadence)?
4. Fees beyond gas, account/API-key requirements for sellers, and terms for a consumer calling app.
5. Signer model and blast radius. In this model the buyer signs EIP-3009 from the wallet that holds the Gateway balance, not from a per-call session key limited by an escrow deposit. A leaked signing key could cost more than one call. Find out whether Privy embedded wallets can sign silently every tick, and how to cap exposure per call (app-enforced cap, a small dedicated Gateway balance, or both).
6. Per-tick authorizations are separate payments, not cumulative vouchers. Confirm how a mid-call failure leaves already-settled ticks (expected: callee keeps them, caller stops signing).

## When the callee collects (settlement timing)
"Collect" means submitting the signed payment so it actually gets paid.
- Escrow rail (cumulative vouchers): not needed during the call. Only the latest voucher counts, so the callee collects once after hangup, and on next launch if the app died, before `expiresAt`.
- Gateway rail: each tick is a SEPARATE authorization, not a running total, and funds are locked only when it is submitted to settle. Waiting does not remove the work. It delays it, leaves the callee holding promises that can fail if the caller spends the balance elsewhere, and creates a burst of submissions at hangup. So the callee collects DURING the call.
- Policy: submit every tick by default (SETTLE_MAX_UNSETTLED_TICKS = 1). Raise it only if the spike shows rate limits, or if Gateway offers batch submission (question 9). At hangup or leg end, submit anything still unsettled immediately. If liveness degrades (missed ack or voucher), submit immediately.
- App crash: keep unsubmitted authorizations in local storage and submit them on next launch until they expire (question 11).
- The same policy applies to each conference leg.

## Dust at the default rate
DEFAULT_RATE_PER_SECOND is 1 base unit/second, so a 1-hour call pays 3600 units ($0.0036). Nanopayments supports payments down to $0.000001 and is gas-free, so this is fine on the Gateway rail. On the escrow fallback the settlement transaction gas could exceed the earnings: measure real Arc gas and decide a MIN_SETTLE_AMOUNT (callee may skip dust; the caller is refunded at reclaim) or let the relayer batch.

## Spike
One day, time-boxed, on Arc testnet against the reference code. Runs in parallel with the call state machine. Proposed pass criteria (agree the numbers before running):
- Settle round trip p95 under 1000 ms.
- One settle every TICK_MS for 10 minutes with no throttling or errors.
- A workable answer to questions 2 and 5 with no Nomino server custody of user funds.
- Withdrawal timing documented and acceptable.

## Decision update (2026-11-24)
Gateway Nanopayments goes first. The custom escrow stays specified only as the fallback. Conference calls (docs/conference-spec.md) are drafted on the Gateway version.

## Extra spike questions for conferences
7. Can an attendee client submit the host's per-tick authorization to `settle` directly (attendee as seller)? Required for "host never calls settle".
8. What happens with N concurrent settle streams funded by one buyer (host)? Rate limits, balance-lock contention, ordering.
9. Is there a batch settle for several authorizations in one call? If yes it could cut calls per tick; do not assume it.
10. Room-wallet option: how long from depositing a small budget into Gateway to being able to sign against it, and can the unspent balance be withdrawn at room end?

11. How long is each authorization valid (the EIP-3009 validity window)? It must outlast any wait, including crash recovery on next launch. Also confirm there is no minimum fee that makes 3-unit settles uneconomic, and that settle does not throttle at one call per tick per active leg.

## Decision gate
- Spike passes -> Gateway is the default testnet rail. The custom escrow (docs/escrow-voucher-spec.md) stays specified as a fallback and is not built unless needed. No custom contract to audit, no callee gas problem.
- Spike fails or is inconclusive -> own escrow + cumulative vouchers is the rail, with `settleFor` or another gas path.
- Either way: keep all metering behind a `PaymentRail` interface (openSession, signTick, verifyTick, settle, refund). Do NOT build both rails in parallel.
