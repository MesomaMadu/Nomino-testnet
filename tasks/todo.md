# Nomino Implementation Checklist

Plan reference: `tasks/plan.md`

---

## Phase 1: UI Alignment & Operational Quick Wins

### Task 1: Align landing & onboarding copy with v4 reality
**Description:** Update landing page metadata, landing copy, and the web onboarding brand panel so they accurately describe current testnet behavior (free contact calls live; paid per-second USDC calls pending testnet rail verification) without promising a pre-ring escrow lock before the payment rail decision is finalized.

**Acceptance criteria:**
- [ ] No meta tag, landing section, or onboarding panel falsely claims "budget locked in escrow before the phone rings" or "first on any blockchain"
- [ ] Copy aligns with `docs/market-notes.md` and `docs/ui-flow.md` copy rules (no "phone line" or "always reachable" claims)
- [ ] Wallet page, New Call dialog, landing page, and onboarding panel tell one consistent story

**Verification:**
- [ ] Tests pass: `bun run test:web`
- [ ] Build succeeds: `bun run typecheck:web && bun run build`
- [ ] Manual check: inspect `/` and `/app` in browser

**Dependencies:** None

**Files likely touched:**
- `index.html`
- `src/web/WebAuthShell.tsx`
- `src/landing/Landing.tsx`

**Estimated scope:** Small (3 files)

---

### Task 2: Surface Nomino ID Copy / Share / QR card on the live Account page
**Description:** Integrate the existing `IdentityCard` component (or equivalent styled card matching `LiveAccount`) into the live `/app/account` page so users can view their formatted `XXXX-XXXX-XXXX` Nomino ID, copy it, copy their shareable call link (`/id/<ID>` or `/@handle`), and display a scannable QR code.

**Acceptance criteria:**
- [ ] `/app/account` displays the user's formatted Nomino ID with working Copy ID, Copy Link, and Show QR actions
- [ ] QR code encodes the share link built via `buildShareLink` from `src/lib/share.ts`
- [ ] Component respects reduced-motion settings and matches the live workspace styling

**Verification:**
- [ ] Tests pass: `bun run test:web`
- [ ] Build succeeds: `bun run typecheck:web && bun run build`
- [ ] Manual check: open `/app/account`, test Copy ID, Copy Link, and QR toggle

**Dependencies:** None

**Files likely touched:**
- `src/web/LiveAccount.tsx`
- `src/web/IdentityCard.tsx`

**Estimated scope:** Small (1-2 files)

---

### Task 3: Make `@handle` optional in onboarding and surface default rate confirmation
**Description:** Update onboarding so new users receive their generated Nomino ID immediately and can skip choosing a `@handle` (per `docs/identity-spec.md`), and explicitly show/confirm `DEFAULT_RATE_PER_SECOND` (`$0.00006/min (default)`) rather than silently applying it.

**Acceptance criteria:**
- [ ] Users can complete onboarding without claiming a `@handle` and still reach `/app/dashboard` with their Nomino ID
- [ ] Users who do want a `@handle` can still claim one during onboarding or later on `/app/account`
- [ ] Default rate is explicitly shown with "Default rate" label and can be kept or changed before entering the app

**Verification:**
- [ ] Tests pass: `bun run test:web && bun test scripts/web.integration.test.ts`
- [ ] Build succeeds: `bun run typecheck:web && bun run build`
- [ ] Manual check: onboard a fresh test account skipping the handle step, verify dashboard and Account page work without a handle

**Dependencies:** Task 2

**Files likely touched:**
- `src/web/WebOnboarding.tsx`
- `src/web/auth-views.tsx`
- `src/hooks/useAuth.ts`
- `src/web/AppBridge.tsx`
- `src/web/LiveAccount.tsx`

**Estimated scope:** Medium (4-5 files)

---

### Task 4: Add a `/readyz` readiness endpoint
**Description:** Keep `/healthz` as lightweight liveness and add `/readyz` that actively verifies PostgreSQL connectivity, Redis `PING`, and signaling queue health/leader lock status so hosting probes and operators can detect degraded dependencies.

**Acceptance criteria:**
- [ ] `GET /readyz` returns HTTP 200 with `{ ok: true, postgres: true, redis: true }` when healthy
- [ ] `GET /readyz` returns HTTP 503 with redacted status details (no secrets/stack traces) if PostgreSQL or Redis fails
- [ ] Integration test covers both healthy and degraded behavior

**Verification:**
- [ ] Tests pass: `bun test scripts/web.integration.test.ts`
- [ ] Build succeeds: `bun run typecheck:web`
- [ ] Manual check: query `/api/readyz` against local server

**Dependencies:** None

**Files likely touched:**
- `apps/server/src/web/routes.ts`
- `apps/server/src/http/routes.ts`
- `scripts/web.integration.test.ts`

**Estimated scope:** Small (2-3 files)

---

## Checkpoint 1: After Tasks 1–4
- [ ] `bun run test:web`, `bun test scripts/web.integration.test.ts`, `bun run typecheck:web`, and `bun run build` all pass
- [ ] Landing page, onboarding, and Account page accurately match v4 behavior
- [ ] Review with human before proceeding to Phase 2

---

## Phase 2: Real-Network Call Reliability (Free Calls)

### Task 5: Implement bounded mid-call reconnect and ICE restart for free calls
**Description:** Replace immediate call termination on transient WebSocket/ICE disconnects with a bounded reconnect grace window for free calls, reauthorizing the active device ticket and triggering WebRTC ICE restart when the socket returns within the window.

**Acceptance criteria:**
- [ ] Brief signaling drop (< grace window) keeps the call alive and re-establishes media via ICE restart without losing the call record
- [ ] Disconnects exceeding the grace window cleanly transition the call to `ended(network)` on both sides
- [ ] Single-writer ordering and device ownership checks in `apps/server/src/web/signaling.ts` remain intact; reconnect timers live in `packages/shared/src/config/call.ts`

**Verification:**
- [ ] Tests pass: `bun run test:web && bun test scripts/web.integration.test.ts`
- [ ] Build succeeds: `bun run typecheck:web && bun run build`
- [ ] Manual check: toggle network/reload socket mid-call between two tabs and verify recovery within grace window and clean teardown beyond it

**Dependencies:** None

**Files likely touched:**
- `packages/shared/src/config/call.ts`
- `apps/server/src/web/signaling.ts`
- `apps/server/src/web/lifecycle.ts`
- `src/web/useWebCall.ts`
- `scripts/web.integration.test.ts`

**Estimated scope:** Medium (4-5 files)

---

### Task 6: Verify real-device speech quality and protections on the configured Turnix TURN relay
**Description:** `TURN_URLS` (`eu-central.turnix.io` UDP/TCP/TLS-443) and `TURN_SECRET` are already configured in `.env`, and the automated relay-only two-browser test passed (`.nomino-local/turnix-hosted-test.log`). Remaining work is real-device voice qualification across separate networks and confirming Turnix quota/private-IP protections.

**Acceptance criteria:**
- [x] `TURN_URLS` and `TURN_SECRET` are configured privately in `.env` (never exposed in client builds or logs)
- [x] Two-browser test passes with `NOMINO_TEST_RELAY_ONLY=1` confirming selected relay candidate pairs, advancing playback, and increasing audio bytes in both directions (`.nomino-local/turnix-hosted-test.log`)
- [ ] Confirm the hosted Turnix relay refuses private/loopback/link-local targets and has bandwidth/spend caps configured
- [ ] Two-person call on separate networks (Wi-Fi + cellular) achieves intelligible speech on both speakers and headsets; RTP loss/jitter/concealed-sample telemetry is logged cleanly

**Verification:**
- [x] Tests pass: `NOMINO_TEST_RELAY_ONLY=1 bun test scripts/web.integration.test.ts` (verified in `.nomino-local/turnix-hosted-test.log`)
- [ ] Manual check: live two-device Wi-Fi-to-cellular call test with echo/noise checks

**Dependencies:** Task 5 (recommended)

**Files likely touched:**
- `docs/stage-4-checklist.md` (record verification)
- `docs/web-backend-review.md` (note Turnix is now configured)

**Estimated scope:** Live ops verification

---

### Task 7: Configure Web Push VAPID keys and verify background incoming calls
**Description:** Generate and configure `WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY`, and `WEB_PUSH_SUBJECT`, verify the Account notifications panel flow, and test background incoming-call alerts on an HTTPS production build (including iOS Add-to-Home-Screen guidance).

**Acceptance criteria:**
- [ ] VAPID keys are generated and stored privately; `/web/push-key` returns the public key
- [ ] Enabling notifications on `/app/account` saves the subscription, caps devices per account, and sign-out unregisters the device
- [ ] With the callee's tab backgrounded on an HTTPS build, an incoming call triggers a push notification that focuses/opens `/app` and lets the callee answer before `RING_TIMEOUT_MS`

**Verification:**
- [ ] Tests pass: `bun test scripts/web.integration.test.ts`
- [ ] Build succeeds: `bun run build`
- [ ] Manual check: background-tab notification test on HTTPS preview/staging (desktop + mobile)

**Dependencies:** None (requires HTTPS for live browser test)

**Files likely touched:**
- `.env` (local/secret store, never committed)
- `public/sw.js` (if notification click/action polish needed)
- `src/web/AccountPanels.tsx`

**Estimated scope:** Small (1-2 files + config)

---

## Checkpoint 2: After Tasks 5–7
- [ ] Free 1:1 calls work reliably across separate networks over TURN with verified speech quality
- [ ] Transient network blips recover cleanly; permanent drops tear down audio and mic streams
- [ ] Background push alerts wake the callee on HTTPS builds
- [ ] Review with human before proceeding to Phase 3

---

## Phase 3: Paid Calls — Decision Gate & Implementation

### Task 8: Run the funded Arc Testnet Circle Gateway Nanopayments spike (Decision Gate)
**Description:** Execute the time-boxed 1-day Gateway Nanopayments spike defined in `docs/payment-rail-decision.md` and `docs/gateway-spike-result.md` using `scripts/gateway-spike.mjs` plus two funded Arc Testnet accounts exchanging signed EIP-3009 authorizations every `TICK_MS` over a WebRTC data channel.

**Acceptance criteria:**
- [ ] `node scripts/gateway-spike.mjs <origin>` and a real browser POST confirm CORS/origin behavior and seller-side settlement from the callee device
- [ ] Measured results recorded in `docs/gateway-spike-result.md`: settle p95 latency (target < 1000 ms), 10-minute sustained run at `TICK_MS` (HTTP 429/error rate), withdrawal batch timing, Privy silent-signing behavior, and per-call exposure cap mechanism
- [ ] Clear go/no-go decision recorded: **Gateway Nanopayments** (pass) OR **v4 Custom Escrow fallback** (fail/inconclusive)

**Verification:**
- [ ] Manual check: inspect settled transaction UUIDs, reconciled balances, and post-disconnect stop-signing behavior on Arc Testnet
- [ ] Verify zero private keys or raw signatures appear in logs

**Dependencies:** Two funded Arc Testnet test accounts + Privy dashboard configured ("Enforce wallet UIs" off)

**Files likely touched:**
- `scripts/gateway-spike.mjs`
- `docs/gateway-spike-result.md`
- `docs/payment-rail-decision.md`

**Estimated scope:** Medium (spike script + live testnet measurement + decision doc)

---

### Task 9: Implement the single chosen payment rail behind `PaymentRail`
**Description:** Define a clean `PaymentRail` interface (`openSession`, `signTick`, `verifyTick`, `settle`, `refund`) and implement **only** the winning rail from Task 8 into the v4 signaling lifecycle and WebRTC data-channel client:
- **If Gateway passes:** caller signs per-tick EIP-3009 authorizations over the data channel; callee verifies and calls `settle` every `SETTLE_MAX_UNSETTLED_TICKS`, persisting unsubmitted ticks locally for crash recovery.
- **If Gateway fails/inconclusive:** implement the v4 `NominoEscrow` contract (`openEscrow`, `settle`, `settleFor`, two-step `requestReclaim`/`finalizeReclaim`, `topUp`), callee-side on-chain escrow verification, and data-channel cumulative session-key vouchers.

**Acceptance criteria:**
- [ ] All metering logic sits behind `PaymentRail` with zero server custody and zero voucher plaintext sent to the signaling server
- [ ] Paid calls transition `calling -> ringing -> connecting -> active` only after payment setup/verification succeeds within `LOCK_TIMEOUT_MS`; failures end as `failed_lock` with zero charge
- [ ] Missed vouchers (`VOUCHER_GRACE_MS`) or missed acks (`ACK_GRACE_MS`) trigger validated `call:end` transitions and stop charging immediately
- [ ] Every required money-path test in `docs/test-plan.md` is implemented and passing

**Verification:**
- [ ] Tests pass: `bun run test:web && bun test scripts/web.integration.test.ts` (plus `forge test` / `arc-forge test --network arc` if escrow fallback is chosen)
- [ ] Build succeeds: `bun run typecheck:web && bun run build`

**Dependencies:** Task 8 (Decision Gate)

**Files likely touched:**
- `packages/shared/src/payment-rail.ts` (new interface)
- `src/web/useWebCall.ts`
- `apps/server/src/web/signaling.ts`
- `apps/server/src/web/lifecycle.ts`
- (If escrow fallback: `contracts/` + settlement submitter)

**Estimated scope:** Large — split into 2–3 sub-tasks once Task 8 picks the rail (interface + client signing/verification, server gate/state binding, settlement + crash recovery)

---

### Task 10: Enable paid call UI, live metering, receipts, and Wallet activity
**Description:** Wire the chosen `PaymentRail` into the Dial dialog, active Call dock/panel, Calls history, and Wallet page so callers see rates and caps upfront, watch live running cost and remaining balance during calls, and both parties get settlement-backed receipts.

**Acceptance criteria:**
- [ ] Non-contact calls show per-minute and effective per-second rate (with up to 6 decimals below `$0.01`, never rounding non-zero to `$0.00`) and check read-only balance before dialing
- [ ] Active paid call displays un-animated timer, running cost, remaining budget, and a low-balance warning at `LOW_BALANCE_SECONDS`
- [ ] `/web/recents` and Wallet activity display real settlement-backed amounts, refunds, and explorer/settlement references (never trusting client-reported amounts)

**Verification:**
- [ ] Tests pass: `bun run test:web && bun test scripts/web.integration.test.ts`
- [ ] Build succeeds: `bun run typecheck:web && bun run build`
- [ ] Manual check: complete a live paid testnet call between two accounts and verify receipts on both sides

**Dependencies:** Task 9

**Files likely touched:**
- `src/web/NewCallDialog.tsx`
- `src/web/CallDock.tsx`
- `src/web/CallPanel.tsx`
- `src/web/LiveCalls.tsx`
- `src/web/pages/Wallet.tsx`
- `apps/server/src/web/routes.ts`

**Estimated scope:** Medium-Large (5-6 files; split UI vs receipts API if needed)

---

## Checkpoint 3: After Tasks 8–10
- [ ] All money-path tests from `docs/test-plan.md` pass
- [ ] Two real funded testnet accounts complete a paid call end-to-end and verify balances + receipts
- [ ] Review with human before proceeding to Phase 4

---

## Phase 4: Hosted Testnet Deployment & Stage 4 Hardening

### Task 11: Deploy to a public testnet host behind Caddy HTTPS
**Description:** Provision a host supporting long-lived WebSockets, UDP (for Coturn), PostgreSQL, and Redis; deploy the production static bundle + Bun server (`NODE_ENV=production`) behind `infra/proxy/Caddyfile`; configure Privy allowed origins and `APP_ORIGINS`.

**Acceptance criteria:**
- [ ] Port 80 redirects to HTTPS with HSTS; `/app`, `/app/dashboard`, `/app/calls`, `/app/wallet`, `/app/account`, `/@handle`, and `/id/<ID>` load directly on hard refresh
- [ ] CSP (`script-src 'self'`, updated `connect-src` for live API/Privy/Arc RPC/Gateway) produces zero console violations in a real browser
- [ ] Real Privy Google and email sign-in, wallet linking, sign-out, and sign-in return to the same Nomino ID

**Verification:**
- [ ] Manual check: walk through `docs/stage-4-checklist.md` against the live hosted URL

**Dependencies:** Tasks 4, 6, 7 (and Task 10 if deploying with paid calls enabled)

**Files likely touched:**
- `infra/proxy/Caddyfile`
- `docs/stage-4-checklist.md`

**Estimated scope:** Small file edits + hosted deployment ops

---

### Task 12: Enable CI browser media test and verify database backup/restore
**Description:** Configure `.github/workflows/web.yml` to run the two-browser WebRTC media integration test in CI (with Playwright + Chromium installed), and verify `infra/backup.sh` backup and clean restore onto a separate PostgreSQL instance.

**Acceptance criteria:**
- [ ] CI installs/runs Playwright + Chromium so `scripts/web.integration.test.ts` always executes the bidirectional WebRTC audio test rather than skipping it
- [ ] Staging/CI verifies direct deep-link routes and production `vite build`
- [ ] `infra/backup.sh` dumps and restores cleanly to a fresh PostgreSQL database with intact users, contacts, and call history

**Verification:**
- [ ] CI workflow passes on a PR/branch
- [ ] Manual check: run `infra/backup.sh` restore drill and verify row counts

**Dependencies:** Task 11

**Files likely touched:**
- `.github/workflows/web.yml`
- `infra/backup.sh`

**Estimated scope:** Small (2 files)

---

## Checkpoint 4: After Tasks 11–12
- [ ] Every applicable box in `docs/stage-4-checklist.md` is checked with live evidence
- [ ] External supervised testnet testers can sign in, add contacts, and complete calls across networks

---

## Phase 5: Post-Core Roadmap Features (Sequenced per `60-scope-roadmap.mdc`)

### Task 13: Creator paid-call links, free first seconds, and pay-to-leave voice notes
**Description:** Implement the core monetization & anti-cold-start features from `docs/features-spec.md`: public creator `/@handle` and `/id/<ID>` dial pages (never revealing live online status to unauthenticated visitors), callee-configurable `freeSeconds` with anti-farming limits, and client-encrypted pay-to-leave voice notes on unanswered calls.

**Acceptance criteria:**
- [ ] `/@handle` and `/id/<ID>` pages show rate and Call button, requiring sign-in before dialing and never exposing live presence
- [ ] `freeSeconds` enforces `FREE_SECONDS_COOLDOWN_H`, `FREE_SECONDS_GRANTS_PER_CALLEE_PER_DAY`, and funded-caller checks
- [ ] Voice notes encrypt audio + payment voucher client-side to callee's key; server stores ciphertext only and enforces `VOICE_NOTE_EXPIRY`

**Verification:**
- [ ] All corresponding tests in `docs/test-plan.md` pass
- [ ] `bun run typecheck:web && bun run build` passes

**Dependencies:** Phase 3 complete

**Files likely touched:**
- `apps/server/src/ledger/schema.sql`
- `apps/server/src/web/routes.ts`
- `apps/server/src/web/signaling.ts`
- `src/web/` (creator view, voice note recorder/player)

**Estimated scope:** Large — split into 3 separate tasks (creator page, free first seconds, encrypted voice notes) when starting Phase 5

---

### Task 14: Host-paid Conference Calls (Mesh up to 4 participants)
**Description:** Build conference rooms per `docs/conference-spec.md`: one mesh room (max `CONFERENCE_MAX_PARTICIPANTS = 4`, `CONFERENCE_MAX_DURATION_MS = 90 min`) where the host pays each attendee per second from one room budget, reusing the 1:1 leg state machine and transitioning cleanly to `unpaid` if the host leaves or the budget runs out.

**Acceptance criteria:**
- [ ] Joining/leaving requires zero on-chain transactions; admission enforces `JOIN_MIN_COVER_SECONDS` and `ROOM_PER_ATTENDEE_CAP`
- [ ] Host Leave vs End for everyone and budget exhaustion follow the `unpaid` continuation rules and `CONFERENCE_MAX_DURATION_MS` hard cap
- [ ] Per-leg receipts and host room summary reconcile against settlement records

**Verification:**
- [ ] All conference tests in `docs/test-plan.md` pass

**Dependencies:** Phase 3 complete

**Files likely touched:**
- `packages/shared/src/config/call.ts`
- `apps/server/src/web/` (room state + leg orchestration)
- `src/web/` (mobile-first conference create/in-room/leave UI)

**Estimated scope:** Large — split into room signaling/budget, multi-peer WebRTC mesh + per-leg payment streams, and conference UI when starting

---

### Task 15: Future v2+ / Pre-Mainnet Track (Not for Testnet v1)
**Description:** Deferred items explicitly outside testnet v1 scope per `.cursor/rules/60-scope-roadmap.mdc` and `docs/project-status.md`:
- Smart wallets on Arc (requires chain support + off-chain/low-latency signature verification)
- Native mobile wrapper with VoIP push + CallKit / ConnectionService (required before any "phone line" / "always reachable" claims)
- Cross-chain funding via Circle CCTP / Bridge Kit, multi-region Coturn with GeoDNS, ENS/Farcaster handle resolution
- Mainnet readiness: independent smart-contract/security audit, legal/regulatory review (telecom/money transmission), dedicated custody/key-management review
