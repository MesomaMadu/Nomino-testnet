# Changes from v2 to v3

Reason: a review of v2 plus a check against Circle and Arc docs on 2026-11-23.

## Corrected / removed
- No claim about a $0.06/min minimum rate (1 base unit/sec is $0.00006/min). Replaced with a per-minute entry rule and an effective-rate display.
- Defaults no longer repeated in rules. Rules use config names; docs/call-flow-spec.md is the only table of defaults.

## Security / spec fixes
- Blocked callers get the unreachable-callee experience (Calling, then No answer, normal timing). No distinct "unavailable".
- Voice-note voucher is bundled inside the encrypted payload. The server never sees it, consistent with the live-call rule.
- Clients report liveness-based ends (`call:end` with a reason); the server validates against state and applies the transition. Transition table now has a Source column.
- `callId` added to `openEscrow` and `EscrowOpened`. Server binds the chain event to the call by callId.
- Callee client verifies the escrow on-chain (callee, callId, open, deposit, expiresAt) and takes voucherSigner from the chain, not from messages.
- Free-seconds anti-farming: daily grants cap per callee, refuse never-funded callers.

## Gas and rail
- `settleFor` + `SettleAuth`: relayer path for zero-balance callees, works with Privy EOAs. Does not solve crash recovery (the relaunch rule does).
- 15-arc-chain: what Circle docs say about Gateway, Paymaster and Gas Station on Arc, including limits.
- Nanopayments: question 1 answered (settle locks buyer funds, verify does not). New open questions on seller identity, signer model/blast radius, per-tick vs cumulative. Spike moved to step 0 with pass criteria and a decision gate.

## Product / UI
- Onboarding flow, tab navigation with motion (reduced-motion respected, never animating call state), and a planned own-profile page stub.
- Report and Block on call summaries and voice notes (no audio retained).

## Build
- `@stripe/stripe-js` must stay in package.json; CI runs a production `vite build`.

## Globs
- Rule globs are now layout-agnostic (name fragments + `.sol`/`contracts`), replacing guessed folder names like `**/app/**` and `**/web/**`. Tighten them once the real tree is known.
