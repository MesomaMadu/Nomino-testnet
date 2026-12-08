# Implementation Plan: Closing Nomino's Current Gaps

Source specs:
- `docs/web-backend-review.md`
- `docs/gateway-spike-result.md`
- `docs/payment-rail-decision.md`
- `docs/call-flow-spec.md`
- `docs/identity-spec.md`
- `docs/features-spec.md`
- `docs/conference-spec.md`
- `docs/stage-4-checklist.md`
- `docs/test-plan.md`
- `.cursor/rules/60-scope-roadmap.mdc`

## Overview

Nomino's landing page, Privy authentication, Nomino ID system, contacts/blocks, and free 1:1 WebRTC contact calls currently work locally and pass unit + synthetic-audio browser tests. What is not yet working falls into five ordered phases: (1) aligning shipped UI/copy and readiness checks with the v4 spec, (2) making calls resilient and reachable across real networks (reconnect, TURN relay, Web Push), (3) passing the Circle Gateway Nanopayments decision gate and implementing the single chosen payment rail behind `PaymentRail`, (4) deploying and verifying the hosted testnet stack, and (5) building post-core roadmap features (creator links, voice notes, conferences, native wrapper).

## Architecture Decisions

- **One payment rail only (`PaymentRail` interface):** Per `docs/payment-rail-decision.md` and `.cursor/rules/60-scope-roadmap.mdc`, run the time-boxed funded Gateway Nanopayments spike first. Implement only the winning rail (Gateway EIP-3009 per-tick settlement OR v4 custom escrow fallback with `settleFor` + challenge window); never build both in parallel.
- **No audio or voucher plaintext on the server:** Media stays WebRTC (Opus + SRTP); payment authorizations travel peer-to-peer over the WebRTC data channel.
- **Config single source of truth:** All timers, rates, and caps remain in `packages/shared/src/config/call.ts` (never hardcoded in UI or routes).
- **Single-writer signaling first:** Preserve the PostgreSQL advisory-lock single-writer model until bounded reconnect and TURN relay metrics are proven in production.
- **Keep `@stripe/stripe-js`:** Required in `package.json` so `bun run build` succeeds with Privy's optional on-ramp bundle.

## Dependency Graph

```
Phase 1 (UI alignment, optional handle, IdentityCard, /readyz)  ── independent quick wins
    │
Phase 2 (Reconnect + ICE restart, live TURN relay, Web Push)    ── real-world free-call readiness
    │
Phase 3 (Gateway Spike ──▶ Rail Decision ──▶ PaymentRail impl ──▶ Paid Call UI & Receipts)
    │
Phase 4 (Hosted TLS/Caddy, live CSP/TURN/Push checks, CI browser media job, backup restore)
    │
Phase 5 (Creator links, free-first-seconds, encrypted voice notes ──▶ Conference calls ──▶ Native/Mainnet)
```

## Task List

### Phase 1: UI Alignment & Operational Quick Wins (Code-Only)
- [ ] Task 1: Align landing & onboarding copy with v4 reality
- [ ] Task 2: Surface the Nomino ID Copy / Share / QR card on the live Account page
- [ ] Task 3: Make `@handle` optional in onboarding and surface default rate confirmation
- [ ] Task 4: Add a `/readyz` readiness endpoint checking PostgreSQL, Redis, and signaling lock

### Checkpoint 1: Phase 1 Verification
- [ ] `bun run test:web`, `bun run typecheck:web`, and `bun run build` pass
- [ ] Visual check of `/`, `/app`, and `/app/account` confirms accurate copy, optional handle flow, and working Copy/QR controls

### Phase 2: Real-Network Call Reliability (Free Calls)
- [ ] Task 5: Implement bounded mid-call reconnect and ICE restart for free calls
- [ ] Task 6: Verify real-device speech quality and quota/private-IP protections on the configured Turnix TURN relay
- [ ] Task 7: Configure Web Push VAPID keys and verify background incoming-call alerts on HTTPS

### Checkpoint 2: Real-World Free Call Sign-Off
- [ ] Two real devices on different networks (Wi-Fi + cellular) complete a voice call over TURN with intelligible audio, echo cancellation, mute, and clean hangup
- [ ] `NOMINO_TEST_RELAY_ONLY=1 bun test scripts/web.integration.test.ts` passes
- [ ] Background push alert opens the workspace tab and allows answering before `RING_TIMEOUT_MS`

### Phase 3: Paid Calls — Decision Gate & Implementation
- [ ] Task 8: Run the funded Arc Testnet Circle Gateway Nanopayments spike (Decision Gate)
- [ ] Task 9: Define `PaymentRail` and implement the winning payment rail in signaling & client
- [ ] Task 10: Enable paid call UI, live metering, receipts, and Wallet activity history

### Checkpoint 3: End-to-End Paid Call Sign-Off
- [ ] All money-path tests from `docs/test-plan.md` pass
- [ ] Two funded testnet accounts complete a paid call, stop billing cleanly on hangup/disconnect, reconcile receipts against settlement records, and verify withdrawal/refund

### Phase 4: Hosted Testnet Deployment & Stage 4 Hardening
- [ ] Task 11: Deploy frontend, Bun API, PostgreSQL, Redis, and Coturn behind Caddy HTTPS
- [ ] Task 12: Enable CI browser media test and verify PostgreSQL/Redis backup restoration

### Checkpoint 4: Hosted Testnet Release Readiness
- [ ] All items in `docs/stage-4-checklist.md` verified on the live host (HTTPS redirect, HSTS, strict CSP `connect-src`, TURN private-IP deny test, deep links on `/app/*`, `/@handle`, `/id/<ID>`)

### Phase 5: Post-Core Roadmap Features
- [ ] Task 13: Ship creator paid-call links (`/@handle`, `/id/<ID>`), free first seconds, and pay-to-leave encrypted voice notes
- [ ] Task 14: Implement host-paid Conference Calls (mesh up to 4 participants, 90-min cap, `unpaid` continuation)
- [ ] Task 15: Track v2+ initiatives (smart wallets on Arc, native mobile wrapper with VoIP push + CallKit/ConnectionService, mainnet contract audit & legal review)

## Risks and Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| Circle Gateway Nanopayments spike fails (CORS/browser settle blocked, rate-limited, or poor p95) | High | Time-box spike to 1 day; fall back cleanly to v4 custom escrow (`openEscrow` + `settleFor` + challenge window) behind the same `PaymentRail` interface |
| Privy silent signing still prompts user every tick | High | Verify "Enforce wallet UIs" is disabled in Privy dashboard during spike; confirm session-key or room-wallet blast-radius cap before shipping paid calls |
| TURN relay abused or misconfigured for private IP ranges | High | Keep TURN credentials scoped strictly to active call signaling; verify Coturn `denied-peer-ip` rules against a live private-IP probe before external testing |
| Real-device microphone/speaker echo or cellular packet loss degrades audio | Medium | Qualify real speech with headsets, laptop speakers, and cellular networks using the new RTP loss/concealed-sample telemetry counters |
| Mid-call reconnect accidentally bills during disconnect (once paid calls ship) | High | Gate reconnect on free calls first; require payment ticks to pause/halt on disconnect before enabling reconnect for paid calls |

## Open Questions

1. **Hosting & TURN provider:** Will you self-host Coturn + Bun + Postgres + Redis on a VPS (using `infra/proxy/Caddyfile` and `infra/coturn/turnserver.conf`) or use managed providers (e.g., hosted TURN + managed Postgres/Redis)?
2. **Gateway spike readiness:** Do you have two funded Arc Testnet accounts ready to run the 1-day Circle Gateway spike, or should we knock out Phase 1 (UI alignment + `/readyz`) and Phase 2 (reconnect/TURN) first?
3. **Privy dashboard settings:** Are `localhost:5173` and your target production domain configured in Privy's allowed origins, with "Enforce wallet UIs" off for embedded wallets?
