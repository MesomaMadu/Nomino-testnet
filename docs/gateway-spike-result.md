# Gateway spike status

**2 December 2026 · Arc Testnet · funded spike pending**

The rules require measured results before enabling paid calls. No funded buyer or two-device run was available for this review. Zero authorizations were signed or submitted. The checkout supplies no evidence for settlement p95, sustained throughput, direct browser settlement, withdrawal timing, or a per-call cap that still holds if the signing key is compromised.

## What Circle documents

- Circle accepts one buyer-signed EIP-3009 transfer per tick. A successful settlement locks that amount and credits a pending seller balance. Keep the returned transaction UUID for reconciliation. The seller gets a withdrawable balance when Circle's batch confirms on-chain. No maximum time to that confirmation is given in the lifecycle description. [Settlement endpoint](https://developers.circle.com/api-reference/gateway-nanopayments/settle-x402payment) · [Batch lifecycle](https://developers.circle.com/gateway-nanopayments/concepts/batched-settlement)
- The USDC authorization binds the chain, Gateway wallet contract, sender, recipient, value, nonce and validity window. Circle currently requires expiry at least three days in the future. The signed message has no Nomino call-ID or budget field. An app budget can stop an honest signer, while an isolated, separately funded wallet can limit how much balance an exposed key controls. Embedded-wallet signing and recovery still require measurement. [Signing guide](https://developers.circle.com/gateway-nanopayments/howtos/eip-3009-signing)
- Circle documents seller-side facilitator integration. These examples establish the request format. Browser-origin permissions, account requirements for this use case, and behavior from the actual callee device still need confirmation. [Integration guide](https://developers.circle.com/gateway-nanopayments/howtos/facilitator-integration) · [Circle's Arc example](https://github.com/circlefin/arc-nanopayments)

## Reproduce

With repository dependencies installed, run `node scripts/gateway-spike.mjs http://localhost:5173` from the repository root. Supply the actual web origin when testing a different deployment. The probe reads Circle's supported x402 kinds and sends the browser's JSON POST preflight to the testnet settle endpoint. It never sends a payment. The execution sandbox blocked the outgoing discovery request during this review. Even a successful OPTIONS response still needs verification with a real browser POST. [Circle discovery endpoint](https://developers.circle.com/api-reference/gateway-nanopayments/get-supported-x402payment-kinds)

For the funded run, use two consenting test accounts and a small dedicated Arc Testnet Gateway balance. Agree the draft thresholds first. Have the buyer sign one fresh, fixed-payee authorization per configured tick. Send it across the WebRTC data channel, and have the callee submit directly to Circle. Record elapsed time, status, HTTP 429s and transaction UUIDs. Retain no signatures or keys in logs. Stop signing on the first missing acknowledgment. Reconcile the accepted payments and measure when the callee can withdraw. Record silent-signing prompts, total authorized spend and balance after disconnect. Conference concurrency, fees, terms and batching of submissions remain open.

The draft proposes a ten-minute uninterrupted run and settlement p95 below one second. A test that fails or finishes inconclusively selects the custom fallback under the decision document. The legacy escrow predates those requirements. This preflight alone qualifies neither payment rail.
