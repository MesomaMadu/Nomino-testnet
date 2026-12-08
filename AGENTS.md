# Nomino – agent instructions
Pay-per-second voice calls between wallets/handles on Arc, settled in USDC.
Voice goes over WebRTC. The chain is only the cash register.

Before touching call flow, billing, or contracts, read:
- docs/call-flow-spec.md
- docs/escrow-voucher-spec.md
- docs/ui-flow.md
- docs/test-plan.md
- docs/features-spec.md
- docs/payment-rail-decision.md
- docs/market-notes.md
- docs/conference-spec.md (draft)
- docs/identity-spec.md (draft)

Rules live in .cursor/rules/. Money-path code (contracts, voucher signing/verification, escrow open/settle) is never merged without the tests listed in docs/test-plan.md.

Build note: never remove `@stripe/stripe-js` from package.json. Production builds (`vite build`) fail without it.

What changed: docs/CHANGELOG-v3.md and docs/CHANGELOG-v4.md.

## Historical pre-v4 implementation notes

The v4 rules above govern new work. The following notes document the previous implementation.

# calls (pay-per-second USDC calling)

> Built with Arc Studio - money-powered apps in minutes

This is the **project memory** - what Arc Studio remembers about building this app. It helps future agents (or humans) understand and extend the project.

---

## What This App Does

Two people hold a voice call and the caller pays the callee per second in USDC on Arc Testnet. The caller locks a budget in an escrow contract, signs a running total every 5 seconds, and a settlement worker pays the callee on-chain and refunds the rest after the call. Full status report: `docs/project-status.md`.

## Tech Stack

- Frontend: React 18, Vite, TypeScript, Tailwind CSS
- Web3: wagmi v2, viem v2, ConnectKit
- Contracts: Solidity 0.8.28 + Foundry. Sources in `contracts/`, unit tests in `contracts/test/*.t.sol`. Build with `bun run contracts:build` (`forge build`), test with `bun run contracts:test` (`forge test`).
- Wallet: injected (MetaMask, etc.)
- Chain: Arc Testnet (Chain ID: 5042002, imported from `viem/chains`)
- Token: USDC (6 decimals) (Address: 0x3600000000000000000000000000000000000000, Chain: Arc Testnet)
- Toasts: Sonner

## Key Files

- `src/App.tsx` - Main application logic
- `src/components/` - UI components
- `src/config.ts` - wagmi config (chains, connectors, transports)

## Share links

- Starter apps already ship `getShareBase`, `buildShareLink` and `installShareSync` in `src/lib/share.ts`; import them instead of rewriting them.
- Keep shareable state in the URL path or query, not in the `#fragment`.
- Never put a secret (private key, claim secret, seed phrase, session token, API key) in the URL path or query, encoded or not: every in-app path and query is mirrored to the visitor's studio.arc.io address bar and browser history and reaches servers. A bearer claim secret goes only in the `#fragment` appended to the share link (`` `${await buildShareLink('/claim')}#${secret}` ``) and is read from `location.hash` on load. A link to the app's own share URL shown inside the app must be copy-only or open in a new tab with `target="_blank" rel="noopener noreferrer"`.
- Build every link a user copies or sends with `buildShareLink()` from `src/lib/share.ts`.
- Keep the `installShareSync()` call in `src/main.tsx` when editing it; it keeps the Studio address bar in step with in-app navigation.
- Navigate inside the app with relative links.

## To Run

```bash
bun install
bun run dev
```

## calls (pay-per-second calling) - project notes

- Spec: parts 1 to 8 received (sections 0 to 15). Section 16 (sources and the TURN security guide) was never received. Billing = `contracts/CallEscrow.sol` (escrow + payer-signed cumulative EIP-712 vouchers, no Gateway). Testnet only.
- Contract: unit tests in `contracts/test/CallEscrow.*.t.sol` (113 passing, also under `arc-forge test --network arc`). Reviewed (no material findings), deployed and source-verified.
- Frontend reads the escrow address from `VITE_CALL_ESCROW_ADDRESS` (append to `.env` after deploy). ABI in `src/abi/callEscrow.ts` (regenerate from `contracts/out` after contract changes).
- Owner decisions still open: hosting provider, product name (`calls` is a placeholder), and the sign-in and wallet redesign (Privy Google login, usernames, in-app wallets). Wallet path A (external wallet, SIWE) is what is built; Path B (Circle email wallet) is superseded by the Privy proposal. Block length is 5 s. The Arc RPC and EVM version items are settled in `docs/open-items.md`.

### Part 2 decisions (spec rules R1-R24)

- Contract hardened for R12-R16: USDC is a constant (0x3600...), constructor checks decimals()==6, no balanceOf-based accounting.
- Stack deviation: web app stays Vite + React (Studio preview), not Next.js. Server is plain Node (`node --env-file=.env server/index.ts`, started with `bun run server`) with `ws`; do NOT run it under Bun, because Bun's http upgrade shim cannot refuse an unauthenticated upgrade with a status line.
- Stage 1 (historical): SIWE sign-in, authenticated WS upgrade (R3), per-message participant check (R4), strict schemas (R17), server-clock ticks (R6), one call per payer (R10). Sessions have since moved to Redis.
- Vite proxies `/api` to the server (`/api/ws` for the socket). Allowed origins come from `APP_ORIGINS` in `.env`.
- Stages 1 to 3 are built and tested. Stage 4 (running TURN, hosting, production edge) is not done.
- Open [O]: Node 26 (Active LTS) untested, Circle wallet contract-execution on ARC-TESTNET, UDP support and backups at the host (see `docs/open-items.md`).

### Part 3 decisions (contract spec sections 5 and 6)

- `contracts/CallEscrow.sol` was rewritten to the owner's session design: openSession / claim (anyone, pays payee only) / finalize (payee or settler) / reclaim (payer, after expiry + GRACE) / setSettler. Voucher type `Voucher(bytes32 sessionId,uint256 cumulativeAmount)`. Constants USDC, GRACE 3600, MAX_DURATION 7200, MIN_BUDGET 1 USDC, MAX_BUDGET 50 USDC. Optional claimAndFinalize was NOT added (owner did not ask).
- Tests: 113 passing (`contracts/test/CallEscrow.*.t.sol`, helpers in `contracts/test-helpers/`). Balanced review: no material findings; Slither only reports the expected block.timestamp comparisons. Deployed to Arc Testnet on 2026-11-12 (see Deployments). OpenZeppelin 5.6.1 is the latest stable 5.x (checked on npm), pinned exactly.
- Repo layout follows spec 4.5 except the web app, which stays at the root `src/` (Studio preview limitation) and the contract, which stays in `contracts/` (Foundry and the deploy tool expect it).
- Shared TS constants in `packages/shared/src/voucher.ts` mirror the contract constants; change both together. The UI reads the escrow address from `VITE_CALL_ESCROW_ADDRESS`.
- Server entry: `apps/server/src/index.ts`, run with `bun run server` (Node, not Bun).

### Part 4 decisions (voucher hot path, app flow, backend, data model)

- Stack now follows spec 8.1: Fastify (JSON-schema validation on every body, `removeAdditional:false`), `ws`, viem, BullMQ, PostgreSQL via `pg` (raw SQL, no ORM), Redis via ioredis. Server deps pinned exact. Server and worker run on Node 24 (`node --env-file=.env`), not Bun.
- Services: `bun run services:up` (infra/compose.yaml). Passwords are random values in `.env`. Server and worker both migrate on boot, serialized with a Postgres advisory lock (found by launching both at once).
- Data model: `apps/server/src/ledger/schema.sql` equals spec 8.2 plus a `salt bytea` column on calls (the lock must be verified against the stored salt) and two CHECK constraints. Terminal state is `SETTLED`.
- Redis: `nonce:`, `sess:` (key is the SHA-256 of the cookie value, a small hardening over the spec), `call:`, `lock:payer:`, `rl:`, plus BullMQ keys.
- Flow: HTTP creates the call and returns terms; client approves exact budget and calls openSession; server verifies the receipt and on-chain session (R7) before ringing. The old WebSocket `call` message was removed on purpose.
- Metering: `apps/server/src/metering`. Block n costs rate x TICK x n (integers). Voucher path = spec 6.4 steps in order, plus a canonical-signature check (low-s, v 27/28) because the contract's ECDSA rejects high-s signatures that still recover locally. EOA payers only (v1 restriction).
- Assumptions made where the spec has not arrived yet (section 8.6 etc.), all marked [T] in `apps/server/src/config.ts`: tick 5 s, ring timeout 30 s, connect timeout 20 s, lock timeout 5 min, expiry safety margin = lock timeout + 60 s, expiry cap = MAX_DURATION minus 120 s. (The payment deadline is now the specified 2 s.) Boot recovery ends every unfinished call (including CREATED/AWAITING_LOCK/RINGING), a superset of the spec.
- Worker (`apps/worker`): settle job per session (job id = `settle-{sessionId}`). Always claim before finalize, re-reads chain state before each write, derives the session id from payer+salt so an unreported lock is still refunded, fee floor 20 Gwei. Needs `SETTLER_PRIVATE_KEY` (generated into `.env`, address `SETTLER_ADDRESS`); that wallet needs Arc Testnet gas to settle (it held 20 USDC when last checked on 2026-11-17). Callees register it with `setSettler`.
- Diagnostics: `bun run diag` (175 end-to-end checks) and `bun run diag:static` (152 checks). Both use a local chain with chain id 5042002 and never touch Arc Testnet. They use ports 3101, 8546, 9201 and 9202, a scratch database and Redis index 1, so run one at a time.
- Known gaps: wallet pop-up for every voucher (spec: the payer signs each block; a browser wallet will prompt every block, so a session-key design is an open product decision); no TURN yet (STEP 4); `WS` message about a finished call returns `not-a-participant`.

### Part 5 decisions (HTTP API, WebSocket protocol, call states, billing algorithm: spec 8.3 to 8.6)

- HTTP API is exactly the 8.3 table: `POST /auth/nonce`, `POST /auth/verify`, `POST /auth/logout` (needs a session), `GET /me`, `PUT /me/profile`, `GET /users/:handle` (handle, rate, availability only), `POST /calls`, `POST /calls/:id/lock`, `GET /calls`, `GET /calls/:id`, `GET /turn-credentials`, `GET /healthz`. The extra endpoints from earlier turns (`/config`, `/callees`, `/auth/me`) were removed; the web app reads deployment info from `GET /me` (`platform`).
- Cookie is `__Host-sid` (HttpOnly, Secure, SameSite=Strict, Path=/, no Domain). Not yet confirmed inside the Arc Studio preview proxy, which rewrites cookie names; if sign-in fails only in the preview, check this first.
- Sign-in verifies domain, URI origin, chain id, nonce (single use), time window, issued-at freshness, then the signature locally (EOA only). A new session id is issued at every sign-in and the presented old one is destroyed.
- CORS allow-list echo (never `*`), `Origin` check on every non-GET, JSON content type only (text/plain parser removed).
- WebSocket: names are `call.cancel|accept|decline|end`, `rtc.offer|answer|ice`, `media.connected`, `voucher {callId, seq, cumulative, sig}`; server sends `call.ring`, `call.state`, `tick {callId, seq, due}`, `error {code}`. 4 KB frames, 40 msg/s, ping 5 s / close after 15 s, buffered-output limit 64 KB, 100 ICE messages per participant per call. There is no `ready` message; the socket opening is the signal.
- States (13): CREATED, AWAITING_LOCK, RINGING, CONNECTING, ACTIVE, ENDING, DECLINED, MISSED, CANCELLED, FAILED, EXPIRED, SETTLING, SETTLED. Every stop goes through SETTLING to SETTLED so the lock is always refunded. Mapping from reasons to states is `stopState()` in `signaling/calls.ts`.
- Billing follows 8.6: DEADLINE 2 s, MISSED_LIMIT 2 consecutive misses, a later cumulative voucher catches up over one missed block, budget must cover 2 blocks at call start. Interpretation note: the spec schedules the next tick after a valid voucher but also tolerates a miss; ticks therefore run on the fixed schedule `connectedAt + seq x TICK` regardless, and a late voucher is accepted only until the next tick replaces the outstanding block.
- TURN: `signaling/turn.ts` issues coturn REST-style credentials (`expiry:userId` + HMAC-SHA1) from `TURN_URLS` and `TURN_SECRET`; `infra/coturn/turnserver.conf` is written but has never been run.
- Client voucher check allows 2 s of clock slack; the browser-side wallet prompt every block against a 2 s deadline is still an open product risk (session key design needed).

### Part 6 decisions (settlement, chain access, performance, security controls, operations: spec 8.7 to 8.11)

- Worker runs with `node --import ./scripts/register-alias.ts`: the loader teaches Node the web app's `@/` alias so the worker can import the generated `src/onchain-money.ts` (never edit that file). Use `bun run server` / `bun run worker`.
- Settlement: queue concurrency 1; simulate, estimate gas (+20%), send with `maxFeePerGas = max(estimate, 20 Gwei)` and priority fee 0, one confirmation, then the contract's own `Claimed`/`Finalized` event is verified. Job id is `settle-{sessionId}` (spec writes `settle:{sessionId}`; BullMQ refuses a colon in custom ids). Contract reverts are classified permanent: alerted at once and retried at the backoff cap; transient errors back off exponentially to a cap and alert after 3 attempts.
- Chain access: viem's built-in `arcTestnet` was verified against spec 2.1 (id, USDC with 18 decimals, primary RPC plus three alternates). All reads and writes use one fallback transport; `CHAIN_RPC_URL` points at a local test node only (chain id is still checked).
- Indexer (worker): polls `getContractEvents` from the `chain_cursor` row `escrow`, batches of 2,000 blocks, only the five escrow events, ordered by block and log index. Cold start uses `ESCROW_DEPLOY_BLOCK` when set, else a 5,000 block lookback. Set `ESCROW_DEPLOY_BLOCK` (read the block from the deploy transaction receipt) right after the escrow is deployed. A `Reclaimed` event closes the call.
- Operations: structured JSON logs with secret redaction (`apps/server/src/log.ts`); Prometheus metrics on loopback ports 9101 (server) and 9102 (worker), never on the public API; alerts are log lines at level `alert` plus `alerts_total`. Checks: settler balance (0.1 USDC floor), queue depth/age, sessions near or past expiry + GRACE, reconciliation every 5 minutes, indexer lag, voucher rejection spikes.
- Sessions: 30 minute idle (sliding) and 12 hour absolute. Rate limits per account: 10 `POST /calls` a minute, 4 ring attempts a minute per payer and callee pair, 20 per callee.
- Edge: `infra/proxy/Caddyfile` (HSTS, CSP with `script-src 'self'`, Permissions-Policy, redirect-only port 80) and `infra/coturn/turnserver.conf` are written but never run here; verify the CSP `connect-src` list in a real browser. `infra/backup.sh` backup and restore is tested by the static diagnostic.
- The web app has a relay-only privacy toggle (needs TURN) and a Reclaim button in history for sessions past expiry + GRACE.
- Spec 9 (WebRTC, TURN and HTTPS configuration) arrived as an empty heading; nothing from it is built beyond what earlier parts required.
- Diagnostics: `bun run diag` and `bun run diag:static`.

### Part 7 decisions (WebRTC, TURN, HTTPS, onboarding, wallet prompts, threat model: spec 9 to 11)

- TURN: the credential format was confirmed against coturn's manual (`timestamp:user`, base64 HMAC-SHA1). `infra/coturn/turnserver.conf` now holds the spec minimum plus the IANA special-purpose ranges (IPv4-mapped, NAT64, 6to4, Teredo, ULA, link-local); `infra/coturn/render.sh` fills secret and realm and refuses weak values. The spec's section 16 security guide was never supplied: compare the deny list against it before going live.
- Onboarding: `OnboardingCard` shows the six caller and four callee steps; billing acknowledgement and mic test are stored as browser flags (`src/lib/flags.ts`). The faucet link there is end-user UI; in chat always point to the Studio sidebar's "Get test USDC".
- Wallet prompts: `EscrowFacts` (escrow address, chain, explorer source link) sits next to every wallet prompt. The source link only resolves after the contract is verified on the explorer; do that right after deploy.
- In-call: meter (elapsed, owed or earned, budget left), connection indicator, "waiting for signature / payment authorisation", Cancel or Hang up in every phase. The server now sends the callee the budget (`call.ring`), running total and a pending-payment flag.
- Cancel while preparing is safe: nothing is reported after the cancel; a lock already sent is refunded by the worker (session id is derived).
- `docs/threat-model-coverage.md` maps each section 11 row to its defence and diagnostic.
- Still outside the spec: Path B (Circle email wallet) is undecided and unbuilt; section 16 and later sections have not arrived.

### Part 8 decisions (prerequisites, test plan, open items: spec 12 to 15)

- `arc-forge`/`arc-cast`/`arc-anvil` v0.8.0-4 are installed in `~/.local/bin` (checksum verified); they are not in the repo. `arc-forge test --network arc` runs all 113 contract tests. Two Arc-specific test rules: clear low storage slots of the USDC address after `vm.etch`, and give invariant tests their own `targetSender`.
- State machine: `ALLOWED_TRANSITIONS` in `ledger/calls.ts` is enforced inside `transition()`; the static diagnostic walks all 169 state pairs. A call always passes SETTLING before SETTLED (`finish()` in the worker). The only bypass is `reopenForSettlement` (late lock).
- Stage 3 load test: `bun run load`. Measured locally: 30 concurrent calls, 1 s blocks, 300 vouchers, mean tick-to-voucher 76 ms, no rejections.
- Open items and their evidence: `docs/open-items.md`. Stage 4 checklist: `docs/stage-4-checklist.md`. Items 9, 11, 12 remain; Node 26 (Active LTS) untested because it cannot be installed in the sandbox.
- USDC at 0x3600... is a verified upgradeable `FiatTokenProxy` (Circle can upgrade it) and supports permit and receiveWithAuthorization.
- Second review fixes: reaper for orphaned live rows (30 s), `AlreadyInCall` guard in `registerLive`, indexer reopens only calls settled as `no_session`, shutdown terminates sockets, client stops reconnecting when the session ended (`onSessionEnded`), `render.sh` writes mode 600, `backup.sh` writes via a temp file.


## Deployments
- CallEscrow on Arc Testnet (5042002): 0x5393128dccfd8f22bd252c3de1e0cd5af63a2555, deployed in tx 0xe9c20b896ce1a57396e94f00e53537b52d7f8d549872a6eabeef0f7857ed7eb9 at block 72073277 (2026-11-12). Deployed by the platform deployer wallet (a different key from the settler; there is no owner, so that wallet has no powers).
- `.env` holds `VITE_CALL_ESCROW_ADDRESS` and `ESCROW_DEPLOY_BLOCK=72073277` (the indexer starts from that block).
- `bun run verify:deployment` (scripts/verify-deployment.ts) compares the live contract with the shared constants, voucher digest and chain id.
- Settler wallet 0x8b5A7557EE3F4cd5505f47F0281DFFD20F106BC0 must hold a little Arc Testnet USDC for gas before calls can settle. On 2026-11-17 it held 20 USDC (native view).

## Preview edge and sign-in notes (found while testing in the Arc Studio preview)
- The preview edge forwards requests under `5173-<id>.e2b.app` and drops `Origin` and `Referer`; on the WebSocket handshake it also drops fetch metadata and keeps only the first subprotocol value. `requestOrigin()` in `http/routes.ts` maps a same-origin request from that host to the allowed site origin (derived from `APP_ORIGINS` for `*.preview.studio.arc.io`, or set `APP_EDGE_HOSTS`). The WebSocket uses a one-time ticket (`POST /ws-ticket`, offered as the only `Sec-WebSocket-Protocol` value).
- When the preview host changes, put the new origin in `APP_ORIGINS`, restart the server and check the log line `origin refused` or `websocket upgrade refused` (they print the headers that arrived, never cookies).
- After a long pause the preview can show "forbidden" from the sandbox front door; reopen the preview. It is not an app error.

## Pending decisions and next work
- Proposed redesign (not started): Privy Google sign-in, unique usernames, onboarding page with create, import or smart wallet. Needs `VITE_PRIVY_APP_ID` and `PRIVY_APP_SECRET` in `.env`. Plan first; it touches about 20 files and replaces the specified wallet sign-in.
- Not yet done: first real paid call between two wallets, TURN server, hosting, callee-side "claim myself" fallback, session-key design for the per-block signature prompt.

## Privy sign-in, usernames and wallets (replaces wallet sign-in; added 2026-11-21)
- Sign-in is Google through Privy. The web app (`src/hooks/useAuth.ts`) sends Privy's access token to `POST /auth/privy`; the server (`apps/server/src/auth/privy.ts`) verifies it locally as an ES256 JWT (issuer `privy.io`, audience = the app id, expiry) against the verification key Privy publishes for the app, then issues its own `__Host-sid` session. `jose` does the verification. SIWE, nonces, `/auth/nonce`, `/auth/verify`, ConnectKit and `SignInCard` are removed. This changes spec 8.3 (the owner chose it).
- Users are identified by `users.privy_did`. `users.address` is nullable until the wallet step. Usernames reuse `users.handle` (unique, lowercase), are chosen once through `PUT /me/username` (`GET /usernames/:name` checks availability; rules and reserved names are in `ledger/users.ts`). `PUT /me/profile` no longer accepts a handle.
- The wallet is never taken from the browser: `PUT /me/wallet` asks Privy (REST, with `PRIVY_APP_SECRET`) which embedded Ethereum wallets belong to the user and links one, once. External and smart wallets are refused (smart wallets are "coming later": their signatures cannot be checked locally). A user with exactly one embedded wallet is linked automatically at sign-in.
- Calling, `POST /ws-ticket` and the WebSocket upgrade need a wallet on the session (`walletRequired`, 409 `wallet-required`).
- Web: `PrivyProvider` > `QueryClientProvider` > `@privy-io/wagmi` `WagmiProvider` (`src/main.tsx`, `src/config.ts`, `src/lib/privy.ts`). `OnboardingPage` has three steps (Google, username, create or import wallet); `OnboardingCard` keeps the funding, microphone and billing checklist. Vouchers are signed with Privy's `useSignTypedData` with `showWalletUIs: false` (silent); transactions keep Privy's confirmation screen. Silent signing only works if the Privy dashboard has "Enforce wallet UIs" turned off.
- Importing a wallet calls Privy's `useImportWallet`: the private key is typed into this page and passed to Privy, never to our API.
- Installable app: `public/manifest.webmanifest`, `public/sw.js` (pass-through only), icons; the service worker is registered only in production builds.
- Diagnostics use a local stand-in for Privy (`scripts/diag/harness.ts`: key pair, token minting, wallet lookup). The server only honours `PRIVY_AUTH_BASE` and `PRIVY_API_BASE` outside production. `scripts/diag/identity.ts` covers usernames and wallets.
- Not testable in the sandbox: the real Google login, `createWallet`, `importWallet`, Privy's confirmation screens and silent signing, because there is no browser. The first run in a real browser is the proof.
- 2026-11-21: Google refuses to load inside a frame, so it cannot sign in from the Studio preview (which sits in the studio.arc.io frame; the preview address returns 403 outside Studio). An email code was added as a second login method (`loginMethods: ['google', 'email']`); it works inside the frame, and the Privy app merges accounts by email, so the same address reaches the same user through either method. Google works when the app is opened in its own browser tab (for example on localhost after downloading the code, or on a hosted site added to Privy's allowed origins).

## UI structure (Nomino design)

- Screens are pure views in `src/ui/` (`auth-screens.tsx`, `app-screens.tsx`, shared pieces in `kit.tsx`). They take formatted props only, so they render without wallet, auth or server code.
- Containers in `src/components/` (`OnboardingPage`, `HomeTab`, `CallsTab`, `WalletTab`, `CallSheet`) read the real hooks (`useAuth`, `useCall`, wagmi, `/api`) and pass values down. `src/App.tsx` is the shell: three tabs, the round call button, and the call sheet.
- Design tokens live in `tailwind.config.js` (ink, canvas, brand, mint, good, bad) and `src/index.css` (the older `var(--...)` names map to the same palette).
- Design preview with sample data: `bun run preview:build` then open `dist-preview/preview.html` (source in `src/preview/`, config in `vite.preview.config.ts`).
- Not in the app because there is no backend for them yet: favourites, notifications, in-app search of people, "Missed" calls from the server (a call with 0 s and 0 charge is shown as missed), and a smart wallet (the build creates or imports a Privy wallet).

## Build note: @stripe/stripe-js

- `@stripe/stripe-js` is listed in `dependencies` on purpose. Privy's optional on-ramp code (`@stripe/crypto`) imports it, and `vite build` fails with "Rollup failed to resolve import @stripe/stripe-js" when it is missing. The app does not use Privy funding, so it never runs; the bundler only needs to find it. `bun run dev` works without it.

## Motion

- Shared helpers are in `src/ui/motion.tsx` (`Slides` for forward/back screens and tabs, `SheetPresence` for the call sheet, `Fade`, `Reveal`). `src/main.tsx` wraps the app in `<MotionConfig reducedMotion="user">`, so movement is dropped for people who prefer reduced motion.

