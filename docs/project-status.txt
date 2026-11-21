# USDC Pay-Per-Second Calling App: Project Status Report

Prepared 17 November 2026, rechecked the same day against the running system (see section 15). Scope: Arc Testnet only (chain id 5042002). Nothing here is deployed to mainnet and no real funds are involved.

This report covers three things: what has been built so far, the frameworks and tools it is built with, and what is still left to do. It is written so that someone who has not followed the project can pick it up.

---

## 1. Summary at a glance

A web application where two people hold a voice call and the caller pays the callee per second in USDC, instead of paying airtime. The caller locks a budget in an escrow smart contract, signs a running total every 5 seconds during the call, and after the call a settlement worker pays the callee on-chain and refunds the rest to the caller.

| Area | State |
|---|---|
| Escrow smart contract | Built, reviewed, tested (113 tests), **deployed and source-verified on Arc Testnet** |
| Backend (HTTP API, WebSocket signaling, billing, ledger) | Built and tested |
| Settlement worker (claim, refund, event indexer, reconciliation, alerts) | Built and tested |
| Web app (Google sign-in, usernames, wallet setup, profile, call, history, checklist) | Built. The earlier wallet sign-in was confirmed working in the preview; the new Privy sign-in is built and tested against a local stand-in, but has **not yet been run in a real browser** |
| Test coverage | Contract: 113 tests. End-to-end diagnostic: 205 checks. Static and environment diagnostic: 173 checks. A load test: 30 concurrent calls |
| First real paid call | **Not yet run end to end.** The settler wallet is now funded (20 USDC), but no call has ever been created on the running system: no profile has been saved yet and no two-device call test has been done |
| TURN relay server | Config written, never run (needs a host with a public IP and UDP) |
| Hosting, TLS, production edge | Config written, never run |
| Mainnet | Out of scope for version 1. Needs a new specification, a professional audit and legal review |
| Google sign-in through Privy, unique usernames, one-page wallet setup (create or import), installable app | **Built on 21 November** (smart wallets shown as "coming later"). Needs its first real-browser run and four Privy dashboard settings (section 12.4) |

---

## 2. What the product does

### 2.1 The roles
- **Caller (payer):** pays for the call.
- **Callee (payee):** sets a handle and a rate, and is paid for the time spent on the call.
- **Server:** relays call signaling, keeps the clock, requests payments, and stores signatures. It never holds money.
- **Settler:** a platform wallet used only to submit the final payout transactions and to pay their gas.
- **Escrow contract:** holds the caller's budget and pays out. This is where the money is settled on-chain.

### 2.2 The life of a call
1. The callee saves a handle and a rate per second (an integer number of USDC units, where 1,000,000 units is 1 USDC). They send one transaction registering the platform settler, then turn availability on.
2. The caller enters the callee's handle and a budget (1 to 50 USDC). The server creates the call and returns the terms: escrow address, chain id, a fresh salt, the payee, budget, expiry, rate and block length.
3. The caller's wallet approves exactly the budget, then locks it in the escrow contract by opening a session. The page sends the transaction hash to the server.
4. The server checks the lock from chain data (receipt succeeded, the call went to the escrow, and the session event matches the stored terms). Only then does the callee's phone ring.
5. The callee accepts. The server hands both sides short-lived relay credentials, and the two browsers exchange the connection setup through the server.
6. When both sides report the audio connected, billing starts.
7. Billing runs in 5-second blocks, paid in advance (section 2.3).
8. The call ends when someone hangs up, or the budget cannot cover the next block, or payment is missed twice in a row, or a side loses its connection, or the server restarts.
9. The settlement worker claims the highest signed total for the callee, then closes the session and returns the rest to the caller. The history shows the duration, the amount and the transaction links.

### 2.3 How the 5-second billing works
- **Block:** 5 seconds. **Block cost:** rate per second multiplied by 5.
- **Amount due for block k:** rate x 5 x k. This is a running total, not a per-block amount.
- At the moment both sides are connected, the server asks for block 1 (paid in advance). Every 5 seconds after that it asks for the next block.
- The caller's app checks that the requested amount is exactly rate x 5 x block number (using the rate from the terms the caller accepted), that the block is not ahead of the elapsed time, and that it fits the budget. It then signs a typed message (EIP-712 voucher) for that total.
- The server verifies the signature locally (no network call), checks the amount matches exactly, and stores the voucher only if it is higher than the stored one.
- The caller has 2 seconds to answer each request. Two misses in a row end the call.
- The server's own clock decides durations. Client time is ignored.
- A call that ends in the middle of a block pays for the whole block.
- Example at a rate of 50 units a second (0.00005 USDC): a block costs 250 units (0.00025 USDC). A 62-second call bills 13 blocks, which is 3,250 units, or 0.00325 USDC. The caller gets back 0.99675 USDC of a 1 USDC lock.

### 2.4 Where the money sits
1. Before the call: in the caller's wallet.
2. Locked: in the escrow contract on Arc Testnet. Not in the app, the server or the settler.
3. After the call: the contract pays the callee up to what the caller signed, and refunds the caller the rest. Both are on-chain USDC transfers visible on the explorer.

The settler can only trigger those two actions. It cannot send funds anywhere else.

### 2.5 Arc-specific rules the build honours
- **One balance, two views.** On Arc, USDC is both the gas token (18 decimals, used for gas and `msg.value`) and an ERC-20 (6 decimals). They are one pool of money. The app shows only the 6-decimal ERC-20 view, never adds the two, and never shows a raw 18-decimal value. All money maths is in 6-decimal integers; gas figures are converted by division by 10^12 for display only.
- **Fee floor.** Transactions with a max fee below 20 Gwei are silently dropped, so every settler transaction uses at least 20 Gwei.
- **Timestamps** are non-decreasing but not strictly increasing, with one-second granularity: the contract and the worker only compare, and ordering of events uses block number and log index, never timestamps.
- **Zero-address and blocklist behaviour:** transfers to the zero address revert, and transfers to or from a blocklisted address revert (and still cost gas). The contract's pay-out and refund are separate functions so one blocked party cannot block the other.
- **USDC is an upgradeable proxy** (a `FiatTokenProxy` that Circle controls). It supports `permit` and `receiveWithAuthorization`, which version 1 does not use.
- **Finality** is deterministic, so one confirmation is treated as final. No randomness is taken from the chain (`PREVRANDAO` is always 0 on Arc).

### 2.6 Pricing notes
- The callee types the rate as an integer number of units per second. 1 unit is 0.000001 USDC, so the smallest possible rate is 0.000001 USDC a second.
- At 50 units a second (0.00005 USDC a second, or 0.003 USDC a minute) a 5-second block costs 250 units (0.00025 USDC). The 1 USDC minimum lock then covers about 20,000 seconds (roughly 5.5 hours) of talk.
- The budget is only a cap. Nothing is charged when it is locked. Unused budget returns after settlement. When the next block would exceed the budget, the call ends automatically.
- The profile screen shows the price per second and per minute next to the rate field. (An early example in the chat used 50,000 units a second, which is 1,000 times higher than intended; the app itself never hard-codes a rate.)

---

## 3. Frameworks and tools

### 3.1 Technology stack

| Layer | Technology | Version in use |
|---|---|---|
| Web app | React, TypeScript, Vite, Tailwind CSS | React 18.3.1, Vite 6.4.5, TypeScript 7.0.2, Tailwind 3.4.19 |
| Wallet connection | wagmi, viem, ConnectKit | wagmi 2.19.5, viem 2.57.5 |
| Data fetching | TanStack React Query | 5.105.3 |
| Server runtime | Node.js, TypeScript run directly by Node (type stripping) | Node 24.22.2 |
| HTTP API | Fastify, with JSON-schema validation on routes | 5.12.8 |
| WebSocket | ws | 8.22.1 |
| Request validation | zod (shared message schemas) | 4.6.7 |
| Database | PostgreSQL (typed SQL through the pg driver) | pg 8.23.1, PostgreSQL 18 image |
| Cache, sessions, queue | Redis through ioredis, queue on BullMQ | ioredis 6.0.0, BullMQ 6.7.1, Redis 8 image |
| Smart contract | Solidity 0.8.28, evm version cancun, OpenZeppelin Contracts | OpenZeppelin 5.6.1 (latest stable 5.x at the time, pinned exactly) |
| Contract tooling | Foundry (forge) and Arc Foundry (arc-forge) | Arc Foundry release v0.8.0-4 (reports Foundry 1.7.1-dev, build of 2 November 2026), installed from the official release with a verified checksum |
| Real-time audio | Browser WebRTC with public STUN, and TURN over TLS (coturn) planned | |
| Signing | EIP-712 typed data (vouchers), EIP-4361 Sign-In with Ethereum | |
| Infrastructure | Docker Compose for Postgres and Redis, Caddy edge config, coturn config | |
| Quality | oxlint (type-aware) and the TypeScript compiler, run as one check | |

### 3.2 Processes
- **Web app** on port 5173 (Vite). In the Studio preview it reaches the backend through a Vite proxy at `/api`, including the WebSocket.
- **Server** on port 3001: the HTTP API and the WebSocket endpoint. One instance in version 1.
- **Worker:** settlement, the event indexer, reconciliation, and operational alerts. One instance.
- **Metrics:** each process serves Prometheus-format metrics on a loopback-only port (9101 server, 9102 worker). They are not reachable through the public proxy.

### 3.3 Repository layout

```
contracts/                 Solidity (Foundry): CallEscrow.sol, tests, test helpers
apps/server/src/           http, auth, signaling, metering, ledger, chain, db, config, logging, metrics
apps/worker/src/           settlement, indexer, operations (alerts, reconciliation)
packages/shared/src/       voucher (EIP-712 definitions, constants), message schemas
src/                       the web app (React): components, hooks, lib, ABI
infra/                     compose.yaml (Postgres and Redis), Caddyfile, coturn config, backup script
scripts/                   diagnostics, load test, deployment verification, helper loaders
docs/                      open items, Stage 4 checklist, threat-model coverage, this report
```

Two deliberate differences from the specified layout: the web app stays in the root `src/` folder because the Studio preview runs it from there, and the contract stays in `contracts/` because the tooling reads it from there.

---

## 4. The smart contract

### 4.1 What it is
`CallEscrow` holds a caller's USDC budget for one call, pays the callee up to the amount the caller signed, and returns the rest. It is immutable: no owner, no admin, no upgrade, no pause, no fees, no `selfdestruct`, no `delegatecall`, no `receive` or `fallback`. It never uses `balanceOf(address(this))` in its logic (accounting is internal), and uses no block value as randomness.

### 4.2 Constants (set at compile time)
- USDC: `0x3600000000000000000000000000000000000000` (the Arc USDC ERC-20 interface, 6 decimals). The constructor reverts unless `decimals()` is 6.
- `MIN_BUDGET` 1,000,000 (1 USDC). `MAX_BUDGET` 50,000,000 (50 USDC). `GRACE` 3,600 seconds. `MAX_DURATION` 7,200 seconds.

### 4.3 Functions
- `openSession(salt, payee, budget, expiry)`: locks the budget. The session id is derived from the payer and salt, so nobody else can squat or front-run it.
- `claim(id, cumulative, signature)`: anyone can submit; funds always go to the stored payee. The cumulative total must be above what is already claimed and within the budget, and the signature must be valid for the payer (EOA or contract wallet). A replayed or lower voucher pays nothing. It never closes the session.
- `finalize(id)`: only the payee or the payee's registered settler. Closes the session and refunds the unclaimed remainder to the payer.
- `reclaim(id)`: only the payer, only after expiry plus GRACE. The escape hatch if nobody settles.
- `setSettler(address)`: a payee registers one settler.
- Views for the voucher digest and the session record.

### 4.4 Deployment
- **Address:** `0x5393128dccfd8f22bd252c3de1e0cd5af63a2555` on Arc Testnet.
- **Deployment transaction:** `0xe9c20b896ce1a57396e94f00e53537b52d7f8d549872a6eabeef0f7857ed7eb9`, block 72,073,277, on 12 November 2026.
- Source is verified on the Arc Testnet explorer.
- `bun run verify:deployment` compares the live contract with the shared TypeScript definitions (constants, voucher type hash, the voucher digest for this contract and chain, the USDC address). All checks pass.
- The platform deployer wallet that sent the deployment has no powers over the contract, since there is no owner.

### 4.5 Review and tests
- A security review (a rule-based check plus a functional and adversarial check) found no material findings. A static-analysis pass reported only the expected `block.timestamp` comparisons, which are acceptable for windows measured in hours. This is not a professional audit.
- **113 Foundry tests pass**, and they also pass under `arc-forge test --network arc`, which applies Arc's own rules (this found and fixed two test-harness issues; see section 8). Coverage:
  - happy paths for open, claim, finalize and reclaim, with exact events
  - every revert path and every boundary (budget limits, expiry limits, the claim window)
  - replayed and lower vouchers, wrong signer, wrong session, wrong amount
  - wrong chain id, wrong escrow instance, wrong domain name or version
  - smart-wallet (ERC-1271) payers
  - a token that blocks transfers to a given address (a blocked payee blocks only their own payout; a blocked payer blocks only their own refund)
  - direct USDC donations to the escrow change no payout
  - re-entrancy from a malicious token inside every token-moving function
  - fuzz tests, and invariant tests (the escrow balance always covers the open remainders, including with donations)
- Measured gas on a local chain: `claim` about 101,000 gas and `finalize` about 55,000 gas. At the 20 Gwei floor that is roughly 0.0031 USDC for the pair. Arc's real figure still needs measuring on testnet.

---

## 5. The backend

### 5.1 HTTP API (all JSON, schema-validated, unknown fields rejected)

| Method and path | Purpose |
|---|---|
| `POST /auth/privy` | **Changed from wallet sign-in:** verify the Privy access token (Google sign-in), create a session |
| `GET /usernames/:name` | **Added:** is this username free? |
| `PUT /me/username` | **Added:** choose the username (once) |
| `PUT /me/wallet` | **Added:** link the user's Privy wallet (checked with Privy, once) |
| `POST /auth/logout` | Destroy the session and close its live connection |
| `GET /me` | Current user, whether the settler is registered, and platform info (escrow, settler, chain id, block length) |
| `PUT /me/profile` | Handle, rate, availability |
| `GET /users/:handle` | Public profile (handle, rate, availability only) |
| `POST /calls` | Create a call and return the terms |
| `POST /calls/:id/lock` | Submit the lock transaction hash |
| `GET /calls`, `GET /calls/:id` | History and one call, participants only |
| `GET /turn-credentials` | Short-lived relay credentials |
| `GET /healthz` | Liveness |
| `POST /ws-ticket` | **Extra, not in the specification:** a one-time ticket for the WebSocket handshake (see section 8.2) |

### 5.2 Sign-in and sessions
- Google sign-in through Privy (replaced the wallet-signature sign-in on 21 November). The browser sends Privy's access token; the server verifies it locally (ES256, issuer, audience = the app id, expiry) against the key Privy publishes for the app. The wallet address is never taken from the browser: the server asks Privy which embedded wallets the user holds and links one, once. External and smart wallets cannot pay in version 1.
- Users are identified by their Privy id. The username (stored lowercase, 3 to 20 letters, digits or underscores, reserved and look-alike names refused, chosen once) is checked by a unique database column so two simultaneous claims cannot both win. Calling, the socket ticket and the live connection all need a wallet.
- Opaque server-side sessions stored in Redis under a hash of the id. A new session id is issued at every sign-in and the old one is destroyed.
- Cookie `__Host-sid`: HttpOnly, Secure, `SameSite=Strict`, path `/`, no Domain.
- Sessions expire after 30 minutes idle and 12 hours absolute. Sign-out and absolute expiry close the live connection.
- CSRF defence: the origin must be on an allow-list for every state-changing request, JSON content type only, and exact-origin CORS (no wildcard).

### 5.3 The live connection (WebSocket)
- Cookie authentication and the origin are checked during the upgrade, before it is accepted. Every message is checked again: the sender must be a participant in the call.
- Strict schemas, 4 KB frame limit, a per-connection message rate limit, ping every 5 seconds and a close after 15 seconds without an answer, and a cap on ICE messages. Slow clients are dropped rather than buffered.
- Message types: `call.cancel`, `call.accept`, `call.decline`, `call.end`, `rtc.offer`, `rtc.answer`, `rtc.ice`, `media.connected`, `voucher` (client to server); `call.ring`, `call.state`, `tick`, `error` plus relayed signaling (server to client).

### 5.4 Call state machine
Thirteen states: CREATED, AWAITING_LOCK, RINGING, CONNECTING, ACTIVE, ENDING, SETTLING, SETTLED, and the stopped states DECLINED, MISSED, CANCELLED, FAILED and EXPIRED (each of which then goes to SETTLING and SETTLED so the lock is always refunded). The allowed-transition table is enforced in the database update itself. A test walks all 169 state pairs and confirms every allowed move is applied and logged once and every other move is rejected.

### 5.5 Data model
PostgreSQL tables as specified: `users`, `calls`, `call_events` (an append-only log), and `chain_cursor`. All token amounts are `numeric(78,0)`, addresses are stored lowercase (enforced by a constraint), and the indexes include a partial index on calls that are not yet settled. One extra column stores the call salt so the session id can always be recomputed.

Redis keys (all with expiry): `nonce:`, `sess:`, `call:`, `lock:payer:` (one active call per payer), `rl:` (rate limits), `wsticket:`, plus queue and alert-throttle keys.

### 5.6 Metering
Implemented as in section 2.3. A tick for each block is sent on a fixed schedule from the connection time, so a missed block does not stop later requests, and a late voucher is accepted only until the next request replaces it. Billing starts only when both sides have reported `media.connected`.

### 5.7 Security controls in place
TLS-only design (the edge terminates TLS; HSTS is sent on every response), authentication before the WebSocket upgrade, exact-amount vouchers, a stored highest voucher that only ever rises (a single conditional update), a canonical-signature check (a high-s twin signature is refused because the contract would refuse it), one active call per payer, lock verified from chain data before ringing, exact-budget approvals, a client-side refusal to sign more than rate x block x number, per-source and per-account rate limits, structured logs with request ids and automatic redaction of secrets, no stack traces in responses, security headers (Permissions-Policy allowing the microphone for the app only, a restrictive Content-Security-Policy on the API, Referrer-Policy, nosniff, no-store), and pinned dependencies with a recorded audit.


---

## 6. The settlement worker and operations

### 6.1 Settlement (when a call enters SETTLING)
1. Read the highest voucher from the database (the source of truth).
2. If it is above zero: simulate `claim`, send it, wait for one confirmation, check the contract's own `Claimed` event, and record the transaction.
3. Simulate and send `finalize`, check the `Finalized` event, and record it.
4. Mark the call SETTLED.

Rules in force: claim always before finalize; every step first reads the contract state and skips what is already done (idempotent); a single writer (queue concurrency 1) so the settler never collides with itself; fees are at least 20 Gwei with a priority fee of 0 and the gas limit is the estimate plus 20 percent; failures are classified (reverts are alerted at once and retried slowly, other failures back off up to a cap, with an alert after 3 attempts); the job id is derived from the session id so a call is never queued twice. A lock that lands after its call was already settled as "nothing to move" is found by the indexer and refunded. A sweep re-queues any stopped call that lost its job.

### 6.2 Event indexer
Polls the escrow's five events (`SessionOpened`, `Claimed`, `Finalized`, `Reclaimed`, `SettlerSet`) from a saved block cursor, in batches of up to 2,000 blocks, ordered by block number and log index. It starts at the recorded deployment block (72,073,277) and, if that setting is ahead of the chain head (a wrong or stale value), ignores it with a warning. It does not use WebSocket subscriptions and does not index USDC `Transfer` logs.

### 6.3 Reconciliation, metrics and alerts
- A scheduled job compares each recently settled call's on-chain claimed amount with the stored highest voucher and alerts on any mismatch.
- Metrics exposed: active calls, calls by end reason, tick-to-voucher latency, voucher rejections by reason, WebSocket connections and drops, settlement queue depth and age, settlement failures, settler balance, RPC error rate, and indexer lag.
- Alerts: settlement failing, a session approaching expiry plus GRACE unsettled (and one past it, when the payer can reclaim), low settler balance, indexer lag, and a spike in voucher rejections.

### 6.4 Chain access
viem's built-in Arc Testnet definition was checked against the specification (id, USDC with 18 decimals as the native currency, the primary RPC and three alternates). All reads and writes go through a primary-then-alternates fallback with retry. No chain call happens on the tick and voucher path.

---

## 7. The web app

### 7.1 Screens and components
- **Onboarding page (three steps):** Continue with Google, choose a username (live availability check), then create a new wallet, import one (private key pasted into a password field and handed to Privy only), or a smart wallet marked "coming later".
- **Wallet card:** your address, the USDC balance (only the 6-decimal view, never the raw 18-decimal native value), network switch if needed, "Export my key", and the Arc Testnet details.
- **Onboarding checklist:** six caller steps and four callee steps, with a link to the test-USDC faucet.
- **Profile card (callee):** handle, rate (with the price per second and per minute in USDC), registering the settler (with a plain explanation of what that allows), and availability.
- **Call card:** look up a callee, enter a budget, read and accept the billing note, optionally hide your IP address (relay only). During a call it shows a live meter (time, amount owed, budget left), connection state, a "waiting for payment authorisation" indicator, mute, and a hang-up or cancel control on screen in every phase.
- **Setup test card:** microphone permission and relay reachability.
- **History card:** past calls with duration, amount and transaction links, and a Reclaim button once the contract allows it.
- **Escrow facts strip:** shown with every wallet prompt: the escrow address, the chain, and a link to the verified source.

### 7.2 Behaviour worth knowing
- Approvals are always for the exact budget, never unlimited.
- Payment signing uses typed data and is silent (no popup every block). Transactions (approval, lock, registering the settler, reclaim) keep Privy's confirmation screen. No plain message is signed anywhere.
- The call flow ignores stale attempts, never leaves a second microphone stream open, and guards against a double click on Answer.
- The live connection reconnects automatically; it asks for a one-time ticket first (section 8.2). If the session has ended it stops retrying and returns to sign-in.

---

## 8. Findings during testing in the Studio preview

### 8.1 Preview access
The sandbox front door requires an access token that Arc Studio normally attaches. After the sandbox was paused for a day, the preview showed "forbidden" until the preview was reopened.

### 8.2 The edge drops browser headers
The preview edge forwards requests to the server under its own host name and strips the `Origin` and `Referer` headers, and on the WebSocket handshake it also strips the fetch metadata headers. Two fixes were made while keeping the security intent:
- For normal requests: when `Origin` is missing, a request the browser itself marks `Sec-Fetch-Site: same-origin` is accepted, mapped from the edge host to the site origin, and that origin must still be on the allow-list.
- For the WebSocket: the page asks for a one-time ticket over an authenticated, origin-checked request, and presents it in the handshake. The ticket lasts 30 seconds, is single use, is tied to the wallet's session, and travels in a header, never in the URL. A present but foreign `Origin` is always refused.
- The edge also forwards only the first `Sec-WebSocket-Protocol` value, so the ticket is offered as the only protocol value and the server echoes it back.
- The preview edge's host looks like `5173-<sandbox id>.e2b.app` while the page is served from `<sandbox id>.preview.studio.arc.io`. The server derives this mapping automatically for Arc Studio preview origins listed in `APP_ORIGINS`, and `APP_EDGE_HOSTS` can add more.
- Watch item: after the final fix, one WebSocket refusal (`origin-or-ticket`) appeared in the server log from the preview host while an older page was probably still open. The connection then held (one live connection recorded). If it recurs, read the `websocket upgrade refused` log line: it prints the headers that arrived, never cookies.

### 8.3 Other issues found and fixed through testing
A startup race when two processes created the tables at once; an error masked by an earlier check; an unpaid-block detection gap; settlement outcomes missed when a lock landed late; a crash path in the upgrade handler; a rate limit shared by all users behind a proxy; polling loops that could overlap; calls that could be left in a stopped state without a settlement job; and a worker crash caused by the generated money module's import alias (fixed with a small loader). Two independent code reviews found about 30 issues in total, and each was fixed and tested.

---

## 9. Testing and measurements

| Check | Result |
|---|---|
| Contract tests (`arc-forge test --network arc`) | 113 pass |
| Diagnostic 1: end-to-end on a local Arc-compatible chain | 205 of 205 checks pass |
| Diagnostic 2: static, specification and environment audit | 173 of 173 checks pass |
| Load test: 30 concurrent calls, 1-second blocks | 300 vouchers paid, 0 rejected, all calls settled |
| Voucher latency (request to accepted), local | mean about 76 ms |
| Database voucher writes, local, 20 connections | roughly 5,700 to 9,300 writes per second (the specification's example target is 200) |
| Lint and type check | clean |

**Diagnostic 1** runs a real server and worker against a local chain with the real contract and checks: sign-in (every refusal case), the origin and ticket rules, the happy path and the exact balances afterward, voucher attacks (wrong amount, wrong signer, high-s twin, wrong call, replay), lock attacks, decline, no answer, cancel, connection timeout, caller disconnect, budget exhaustion, missed payments, a heartbeat that stops, a server crash in the middle of a call, one-call-per-payer, a busy or offline callee, per-account rate limits, sessions expiring, logs free of secrets, request ids, security headers, metrics, indexer cursor and duplicates, reconciliation mismatches, a low settler balance, a settlement that fails and the payer reclaiming after expiry, a late lock being refunded, and the settlement sweep.

**Diagnostic 2** checks the specification clause by clause (the absolute rules, billing parameters, the API surface, security headers, the TURN and edge configs, onboarding, wallet prompt rules, the threat model rows), the database against the specified schema and indexes, a measured write benchmark, the state machine, the live preview path, services, backup and restore, and the dependency audit.

---

## 10. Where the build differs from the specification

| Specification | What was built | Why |
|---|---|---|
| Web app in Next.js | React with Vite | The Studio preview runs a Vite app |
| Server on Node.js | Node.js (Bun was rejected: it cannot answer a refused upgrade with an HTTP status) | Rule R3 needs a refusal before the upgrade |
| Job id `settle:{sessionId}` | `settle-{sessionId}` | BullMQ does not allow a colon in custom ids |
| Contract tests under Arc Foundry | Done (113 pass) | |
| Repository layout with `apps/web` and `packages/contracts` | Web app in root `src/`, contract in `contracts/` | Preview and tooling constraints |
| Endpoint table in section 8.3 | `POST /ws-ticket` added (the preview edge strips handshake headers); sign-in changed to `POST /auth/privy` with `GET /usernames/:name`, `PUT /me/username` and `PUT /me/wallet` added, `/auth/nonce` and `/auth/verify` removed | Your 15 November decision: Google sign-in through Privy |
| Origin check on every state-changing request | The same, plus a same-origin fetch-metadata fallback behind the edge | The edge drops `Origin` |
| Next tick scheduled after each valid voucher | Ticks on a fixed schedule from connection time | The specification text was internally inconsistent with the 2-miss tolerance; this was flagged and chosen |
| Transitions listed in the diagram | A few extra legal moves (for example, CREATED to FAILED on a server restart) | Needed for restarts and timeouts |
| Worker as a separate app | Worker imports the server's ledger and chain modules | Avoids duplicating the data layer |
| Session key `sess:{id}` | Redis key uses a hash of the id | A leaked Redis dump cannot be replayed as cookies |

---

## 11. Decisions and settings in force

- Block length 5 seconds, voucher deadline 2 seconds, 2 misses in a row end the call, heartbeat 5 seconds with a 15-second timeout, ring timeout 30 seconds, connect timeout 20 seconds, lock timeout 5 minutes, relay credential lifetime 10 minutes.
- The budget must cover at least two blocks at the callee's rate.
- Rate limits per minute: 120 sign-in requests per source address, 10 call creations per account, 4 rings per payer-and-callee pair, 20 rings per callee.
- Only regular key-pair (EOA) wallets may pay in version 1, so voucher signatures can be checked locally.
- The platform takes no fee. The settler pays settlement gas.

---

## 12. What is left to do

### 12.1 Needed before the first real paid call
1. ~~Fund the settler wallet.~~ **Done:** on 17 November it held 20 USDC (native view). The worker alerts below 0.1 USDC.
2. **Run a real call between two wallets on two devices** (the first call on the running system; the database holds no calls and no saved profiles yet). Suggested procedure, using a rate of 50 units a second:
   - Both people: open the preview, connect a wallet on Arc Testnet, sign in, and get test USDC (the Studio sidebar button, "Get test USDC"). The caller needs at least 1 USDC.
   - Callee: save a handle and a rate of 50, send the `setSettler` transaction for the platform settler address shown on the profile card, and turn availability on.
   - Caller: run the setup test, tick the billing note, enter the callee's handle and a budget of 1 USDC, approve the exact budget, confirm the lock.
   - Callee: accept the ring. Caller: approve the signature request every 5 seconds within 2 seconds (this is the known usability problem, section 12.3). Hang up after about 30 seconds.
   - Afterward: history on both sides shows Settled, the callee's balance rose by the billed amount (for 30 seconds about 0.0015 USDC), the caller's lock came back except for that amount, and the explorer shows the claim and the finalize transaction.
3. Re-run both diagnostics after any change that comes out of that test.

### 12.2 Specification items not yet built or confirmed
- **TURN relay server:** not running. It needs a host with a public IP, open UDP and TLS ports, a domain and certificate, and then the server settings `TURN_URLS` and `TURN_SECRET`. The config and the render script exist but have never been run.
- **Section 16 security guide:** the full relay deny-list guide was never received, so the deny-list I wrote (the specification minimum plus additional special-purpose ranges) must be compared against it before going public.
- **Hosting and the production edge:** the Caddy config (TLS, HSTS, CSP, redirect-only port 80, the `/api` proxy) and the CSP `connect-src` host list are untested in a real browser. A host that keeps WebSockets open and supports UDP is required.
- **Stage 4 security checklist:** most items are covered by tests; the ones that need real hosting remain (a live relay attempt to a private address, certificate renewal, the redirect from HTTP).
- **Node.js 26:** now the Active LTS. Everything was tested on Node 24; run both diagnostics on 26 before pinning it.
- **Managed database and Redis, and the backup method on the chosen host.** Backup and restore are tested locally only.
- **Gas figures on Arc itself:** claim and finalize costs were measured on a local chain only.
- **`__Host-sid` cookie in the Studio preview:** sign-in works there, but the cookie behaviour is only proven for the flows exercised so far.
- **Circle email or social wallet path (Path B):** undecided. Whether Circle's user-controlled wallets can execute contract calls on Arc Testnet is still unconfirmed.

- **One-click deploy targets cannot run this backend.** Arc Studio can publish a web build to Netlify, Vercel or Hugging Face, but those hosts serve the browser app only. This project also needs a long-lived server for WebSockets, a settlement worker, PostgreSQL, Redis and, for relayed calls, coturn. Publishing only the web build would give a site with no API. Hosting needs a machine or platform that can run those processes (see section 12.2 and `docs/stage-4-checklist.md`).
- **Data durability.** In development PostgreSQL and Redis run in containers with named volumes (`pgdata`, `redisdata`) and Redis append-only persistence, so data survived a multi-day pause. Production needs managed databases with backups.

### 12.3 Product and design decisions pending
- **The wallet prompt every 5 seconds.** With a browser wallet, the caller must approve a signature every block within 2 seconds. This is very hard for real users. Options: silent signing with an in-app wallet (see 12.4), or a session-key design where the caller authorises a temporary key once per call (this needs a contract change).
- **Short-call economics.** At 0.00005 USDC per second, one minute of talk (0.003 USDC) is worth about the same as the settlement gas. Options: a minimum billable time, a minimum call price, or a platform fee.
- **A "claim myself" fallback for callees.** Today a callee depends on the platform settler. If it fails, the callee cannot claim on their own because the server holds the caller's signature, and after the claim window the caller can take everything back. A callee-side claim button (with the server handing over the signed voucher) would remove that dependency.
- **Budget presentation.** Show the budget as minutes at the callee's rate, and state clearly that only used time is paid. An "extend call" feature would need a second locked session, since the contract has no top-up.
- **Per-callee payout address** if callees should be paid somewhere other than their sign-in wallet.

### 12.4 Privy sign-in, usernames and wallets (built on 21 November, not yet proven in a browser)
What now exists: Google sign-in through Privy, unique usernames chosen once, a one-page setup where the user creates or imports a wallet (a smart wallet is shown as "coming later"), silent payment signing, an installable web app (manifest, icons and a pass-through service worker that only runs in a production build), Privy domains in the production security policy, and about 45 new automated checks (token rules, usernames including a simultaneous-claim race, wallet linking rules, Privy being down).

What is still open:
- **Privy dashboard settings (yours):** as read from the public app configuration on 21 November, Google login still showed as off, the allowed-domains list was empty, "Enforce wallet UIs" was on (this forces a confirmation popup on every signature and breaks silent payment signing), and the embedded wallet mode read "user-controlled-server-wallets-only". Please re-check these after saving: Google on, both site addresses allowed, Enforce wallet UIs off, and wallets creatable from the app by the user (Ethereum, EOA). Email and external wallet logins are also on and can be switched off for a Google-only flow.
- **The first real-browser run.** The build sandbox has no browser, so Google login, `createWallet`, `importWallet`, Privy's confirmation screens and silent signing have only been type-checked and exercised against a local stand-in for Privy.
- **Import and private keys.** Privy's import takes the key from our page (typed into a password field) and passes it on; the key is never sent to our server, but it does pass through the page. A fresh wallet is safer.
- **Smart wallets:** need chain support confirmed on Arc and a server-side signature check that does not call the chain on every block.
- **The Studio preview:** Privy uses an embedded frame for key handling; it may not work inside the preview's own frame.
- **Wallet class:** external and smart wallets cannot be the payer in version 1; only a wallet created or imported in Privy can.
- **Packaging:** an installable web app was built. A native mobile app would be a separate project; incoming calls still ring only while the app is open.
- Wallet options compared (from the discussion): Privy embedded wallets can sign silently and the user can export the key; Circle user-controlled wallets need a PIN for every signature; Circle developer-controlled wallets let the server sign with no prompts but make the platform a custodian.
- A different, larger option raised earlier: Circle Gateway nanopayments (gasless payments down to $0.000001). It would replace the per-call lock and settlement gas, but it is a redesign, and you ruled it out for version 1.

### 12.5 Before any mainnet use (not in scope for version 1)
- A professional contract audit (the contract is immutable and not audited).
- Legal advice on telecom, money-transmission, custody and KYC rules in the operating country. Nothing here is legal advice.
- A new specification: version 1 forbids any mainnet configuration.
- A custody and key-management plan if the platform ever holds user keys: an isolated signing service, spend limits, withdrawal controls, monitoring and recovery.
- Arc Studio does not deploy to mainnet or sign for you. Any mainnet use must be deployed, reviewed and operated by you.
- Note that USDC on Arc is an upgradeable, blocklist-capable token controlled by Circle, which is a dependency to document for users.

### 12.6 Known limitations to keep in mind
- The dependency audit flags 8 packages, all inherited from the template's Circle and WalletConnect libraries. None is reachable from the server or the worker.
- viem is held at the template's 2.57.5; a few patch releases are newer.
- One server instance only. Running more than one needs sticky routing and shared live state, which is not designed.
- Incoming calls ring only while the app is open in a browser tab.
- The console in the preview can show hot-reload errors after edits; refresh the preview to clear them.
- **No automated browser tests.** The user interface is verified by compile, lint, static checks and your own sessions, not by a scripted browser. There is no browser in the build sandbox, so the screens were never visually checked by the build agent.
- **Real audio has never been tested.** The WebRTC path (offer, answer, relay, microphone) is exercised only through message-level tests and the setup card. A call between two real devices still has to prove it.
- **The client-side voucher check** (refuse any amount that is not exactly rate x block x number, with 2 seconds of clock slack) is covered by unit-style checks in the static diagnostic but not by a real wallet signing.
- **Test data on the running system.** The development database holds 19 users, all created by diagnostic sign-ins and your own sign-ins, none with a handle. They are harmless and can be cleared.
- Settlement gas is paid by the settler, so very short calls at very low rates lose the platform money (section 12.3).

---

## 13. How to run and verify

```
bun run services:up          start Postgres and Redis (Docker)
bun run server               start the API and WebSocket server
bun run worker               start the settlement worker
bun run dev                  web app (already running in Studio)
bun run check                lint and type check
bun run contracts:test       contract tests (standard Foundry)
bun run diag                 Diagnostic 1: end to end on a local chain
bun run diag:static          Diagnostic 2: specification and environment audit
bun run load                 load test with concurrent calls
bun run verify:deployment    compare the live contract with the shared definitions
arc-forge test --network arc contract tests under Arc's own rules
```

### 13.1 Settings the code reads (names only, never values)
Required for the server: `DATABASE_URL`, `REDIS_URL`, `VITE_CALL_ESCROW_ADDRESS`, `SETTLER_ADDRESS`, `APP_ORIGINS`. Required for the worker: `SETTLER_PRIVATE_KEY` (secret, worker only). Optional: `ESCROW_DEPLOY_BLOCK`, `APP_EDGE_HOSTS`, `TURN_URLS`, `TURN_SECRET`, `VITE_STUN_URLS`, `CHAIN_RPC_URL` (a local chain for tests only), `RPC_PROXY_BASE_URL`, `RPC_PROXY_CHAINS`, `RPC_PROXY_TOKEN` (provided by Arc Studio), and tuning values for ports, timings, rate limits, retry and alert thresholds (`SERVER_PORT`, `METRICS_PORT`, `WORKER_METRICS_PORT`, `TICK_SECONDS`, `PAYMENT_TIMEOUT_MS`, `MISSED_LIMIT`, `HEARTBEAT_MS`, `HEARTBEAT_TIMEOUT_MS`, `RING_TIMEOUT_MS`, `CONNECT_TIMEOUT_MS`, `LOCK_TIMEOUT_MS`, `SESSION_IDLE_SECONDS`, `SESSION_ABSOLUTE_SECONDS`, `PG_POOL_MAX`, the `RL_*` limits, `SETTLE_*` retry settings, `SETTLER_LOW_BALANCE_UNITS`, `INDEXER_*`, `RECONCILE_INTERVAL_MS`, `OPS_INTERVAL_MS`, `SWEEP_INTERVAL_MS`, `RECLAIM_WARNING_SECONDS`, `REJECTION_ALERT_PER_MINUTE`). Secrets live only in `.env`, which is excluded from version control.

### 13.2 Key identifiers
- Chain: Arc Testnet, id 5042002. Explorer: `https://explorer.testnet.arc.io`.
- Escrow: `0x5393128dccfd8f22bd252c3de1e0cd5af63a2555` (deployed at block 72,073,277).
- Settler wallet (address only): `0x8b5A7557EE3F4cd5505f47F0281DFFD20F106BC0`.
- USDC (ERC-20 interface): `0x3600000000000000000000000000000000000000`.

### 13.3 Operational notes
- **After the sandbox is paused and resumed,** the server, worker, Vite and the two containers kept running when last checked. If any is down, start the containers with `bun run services:up`, then `bun run server` and `bun run worker` (each in the background with output to a log file). Start the server and the worker one after the other, and kill an old process before starting a new one.
- **Logs (development):** the server writes structured JSON lines, one per request plus warnings and alerts; the worker does the same. Cookies, tokens and keys are redacted by name. Useful lines to search for: `origin refused`, `websocket upgrade refused`, `alert`.
- **Preview address changes.** The allowed origin is read from `APP_ORIGINS` when the server starts. If the preview address ever changes, update `APP_ORIGINS` and restart the server; nothing else needs to change for Arc Studio previews.
- **Diagnostics are isolated from development.** They start their own server, worker and local chain on ports 3101, 8546, 9201 and 9202, use a scratch database and Redis index 1, and tear everything down. Run only one at a time. The static diagnostic also exercises the live dev stack on port 5173.
- **Escrow changes** require changing the contract, regenerating `src/abi/callEscrow.ts`, the shared constants in `packages/shared/src/voucher.ts` and the deployed address together.
- **Never put secrets in chat or in the repository.** The settler key and the database and Redis passwords live only in `.env`, which is excluded from version control.

---

## 14. Related documents in this project
- `docs/open-items.md`: how each open item in the specification was settled.
- `docs/stage-4-checklist.md`: the prerequisites and the hosted-testnet security checklist, ticked as far as possible.
- `docs/threat-model-coverage.md`: each threat in the specification mapped to its defence and the check that proves it.
- `README.md` and `AGENTS.md`: setup and project notes.

---

## 15. Decisions, specification coverage and recheck notes

### 15.1 Decision log (owner decisions across the project)
| When | Decision |
|---|---|
| 4 Nov | Separate application, not a feature of an existing app. Billing by an own escrow contract with signed cumulative vouchers, no Circle Gateway or nanopayments in version 1. Everything over HTTPS and WSS. Arc testnet only. Tight security alongside speed and efficiency. |
| 4 Nov | Recommended defaults taken until told otherwise: external wallet sign-in first (Circle email wallets later), a block length of 5 seconds, `calls` as a placeholder product name. The hosting provider is still undecided. |
| 6 Nov | The specification parts arrived over several turns and were implemented in order: contract design, voucher format, flow and backend, API and states, settlement and operations, relay and onboarding, test plan. |
| 12 Nov | "Deploy": the escrow was deployed to Arc Testnet and source-verified. |
| 13 Nov | Rate example corrected: callees can price at 0.00005 USDC a second (50 units). |
| 15 Nov | Proposed redesign: Google sign-in through Privy, unique usernames, an onboarding page with create, import or smart wallet, all in one place, delivered as an application. |
| 21 Nov | "Do the rest": the Privy redesign was built (Google sign-in, usernames, create or import wallet, silent payment signing, installable app). The wallet sign-in was removed. |

### 15.2 Specification coverage
- **Received:** parts 1 to 8, covering sections 0 to 15 (scope, Arc facts, the 24 absolute rules, architecture, contract, vouchers, flow, backend, WebRTC and TURN, frontend, threat model, prerequisites, test plan, change log, open items). **Never received:** section 16 (the source list, including the full TURN security guide). Section 9's text arrived in a later upload after first coming through empty.
- **Absolute rules R1 to R24:** each is enforced in code and checked by a diagnostic. R23 (testnet only) holds: the chain definitions for other networks in the generated template files are unused, and no mainnet address, key or endpoint is configured. R24 (resolve open items before building the part they touch) was followed; items that need a host or a decision are listed below.
- **Threat model:** each row of the specification's threat table is mapped to its defence and the check that proves it in `docs/threat-model-coverage.md`.

### 15.3 Open items from the specification (section 15) and their status
| # | Item | Status |
|---|---|---|
| 1 | Canonical RPC and explorer domain | Settled: the `.io` addresses (all four RPC hosts answer chain id 0x4cef52; the legacy `.network` still answers) |
| 2 | Compiler and `evm_version` | Settled: solc 0.8.28 with cancun, which is below both Prague and Osaka; 113 tests pass under Arc Foundry |
| 3 | Latest OpenZeppelin 5.x | Settled: 5.6.1, pinned |
| 4 | Node.js Active LTS | Partly: Node 26 is Active LTS, only Node 24 could be installed and tested |
| 5 | Current library versions | Settled: pinned to the current stable releases (viem is held at the template's patch level) |
| 6 | Sign-In with Ethereum utilities | Settled: provided by viem |
| 7 | `permit` and `receiveWithAuthorization` on Arc USDC | Settled: both exist (USDC is an upgradeable proxy) |
| 8 | coturn credential format | Settled: `timestamp:user` and base64 HMAC-SHA1 |
| 9 | Circle user-controlled wallet contract execution on Arc | Open |
| 10 | Database throughput | Measured locally (thousands of writes a second); re-measure on the hosted database |
| 11 | UDP support at the host | Needs the host |
| 12 | Backup and restore at the host | Needs the host (the local method is tested) |
| 13 | Gas for `claim` and `finalize` | Measured on a local chain; measure on Arc Testnet |

### 15.4 Recheck record (17 November 2026)
The report was rechecked three times against the system and the whole conversation.
- **Pass 1, facts against the running system.** Confirmed: the escrow matches the shared definitions; the server, worker, Postgres, Redis and Vite are running; lint and type check are clean; 113 contract test functions exist; the metrics show an indexer lag of 0. **Corrected:** the settler wallet now holds 20 USDC (the report had it empty); the Arc Foundry version wording; stale statements in the project notes (old test counts, an old payment timeout, an old loader file name); and the finding that no call or profile exists yet on the running system.
- **Pass 2, the conversation against the report.** Added what was missing: the decision log, specification coverage and open-item table, the Arc-specific rules, pricing notes, the preview edge details (host mapping, single subprotocol value, the watch item), the wallet-option comparison and the Gateway alternative, operational notes, a step-by-step first-call procedure, and the limitations around browser testing and real audio.
- **Pass 3, final verification** re-ran everything after the corrections and is recorded in section 16.

---

## 16. Final verification (17 November 2026, 11:09 UTC)
| Check | Result |
|---|---|
| Diagnostic 1, end to end on a local chain | 175 of 175 pass (re-run after the last code change, a text change on the profile screen) |
| Diagnostic 2, specification and environment audit | 152 of 152 pass |
| Lint and type check | 0 warnings, 0 errors |
| Deployed escrow against the shared definitions | Matches |
| API routes in the code against the table in section 5.1 | Same 12 endpoints |
| Timing, limit and size settings in the code against sections 2.3, 5 and 11 | All values match (block 5 s, deadline 2 s, 2 misses, ping 5 s and 15 s timeout, ring 30 s, connect 20 s, lock 5 minutes, session 30 minutes idle and 12 hours absolute, 4 KB frames, relay credentials 10 minutes, batches of 2,000 blocks) |
| Redis key prefixes in the code against section 5.5 | Same |
| Settler wallet on Arc Testnet | 20 USDC (native view) |
| Running processes | Web app, server, worker, Postgres and Redis all up |
| Calls and profiles on the running system | None yet |
| Document hygiene | No secrets, no private keys, no cookie values; the only addresses are public ones |

What the three passes did not and could not check: a real two-device call with live audio, the TURN relay, the production edge, Node 26, and any behaviour inside a real browser beyond what you have exercised in the preview.
