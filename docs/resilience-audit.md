# Nomino call reliability audit

21 December 2026 · Local working tree · Release decision **Hold**

The free-call path passed local state and protocol tests. Live audio, a signed Android build, hosted database behavior, and payment settlement still require independent evidence. No deployment, account provisioning, funds movement or APK replacement took place. The concept video illustrates proposed interactions.

## What changed across the three passes

1. **Baseline and first audit.** Inventoried 388 tracked files, scanned 367 text files and classified 21 binaries. Reviewed the landing entry, web and mobile bridges, Kotlin client, deployment routes, Android manifest and call, identity and payment specifications. HTTP polling and WebSockets used different call state. The integration schema lacked fields installed separately at startup. Moved the startup DDL into the shared migration and put both transports on the same PostgreSQL call service. Initial regression run passed six integration cases with 82 assertions. The browser case was skipped.
2. **Second review and deeper audit.** Reopened the discussion and checked the Android and interruption requirements. Added platform Telecom, call-scoped foreground service, Android push integration, invite freshness checks, expiration and media watchdogs. Kept wallet ownership verification in the native handoff. Preserved Bun query strings, applied the public route list to Vercel and checked explicit encrypted-note consent. Ten unit and eight integration cases passed. The live browser attempt failed before navigation.
3. **Final review and audit.** Reopened the discussion and compared all twelve targets below. Added paired packet-progress checks, caller-specific revocable free passes, expiration tests, a replay guard after voice-note deletion, and an offline payment volume model. Corrected funding prompts while the paid path remains disabled. The final run passed 11 unit tests and 10 integration tests with 141 integration assertions. One browser case was skipped in the offline run.

## Acceptance evidence

| Target | Evidence | Still required |
| --- | --- | --- |
| Wi-Fi to mobile data | ICE restart and recovery logic on both clients, with a six-second minimum delay for local failures | Switch networks on real devices, verify the same call ID and audio in each direction |
| Five seconds offline | Simulated server clock preserves active state | Interrupt real connectivity during speech |
| Fifteen seconds offline | Simulated recovery keeps the original start time and returns to healthy after both acknowledgments | Verify uninterrupted UI and restored audio on real clients |
| Incoming GSM call | Telecom hold and audio-focus callbacks suspend microphone and playback. Interruption is reported to the server | Test GSM hold, resume, mute and Bluetooth on devices. Billing is off |
| Recipient battery failure | Missing heartbeat closes the free session after the recovery window on sweep or subsequent access | Power down a handset and verify settlement once a payment rail is live |
| Caller loses connectivity | Per-party 25-second recovery limit and local watchdogs. No elapsed-time charge | Long partition and network changes with a funded test call |
| Duplicate payment | Duplicate invitations and ready events tested. The offline model deduplicates synthetic intervals | Prove idempotent settlement on the chosen provider with replay and process crashes |
| Locked Android screen | Conditional FCM source set, high-priority data message, signed recheck and CallStyle notification | Firebase-enabled APK, locked screen, background restrictions, notifications denied, process death and Doze |
| Expired call | Repeat migration, expired push lookup, restore, poll and late answer all checked locally | Delayed and reordered provider delivery with phone clock skew |
| One-way failure | Tests compare increasing peer sends with two stalled receive samples, ignore intentional mute and clear after progress | Force a single direction to fail and measure restored playback. Counters cannot prove audibility |
| Relay-only audio | Authenticated TURN configuration and media sampling code present | Browser fixture with relay-only ICE, increasing audio bytes and advancing playback on both sides |
| Restart | Restore and repeated schema application tested against the same PGlite database | Kill the live process, restart against PostgreSQL, test parallel writers, reconnect and reconcile any outstanding payments |

## Operation and limits

- Server state is authoritative. An active free call requires the answering device and both readiness events. Recipient contacts and explicitly issued free passes qualify. Adding a recipient to one's own contacts does not entitle the caller to free media. Existing clients that omit health reports will time out. Release compatible clients and backend together, with a new signed APK before replacing the landing download.
- The default incoming policy remains everyone. Signed clients can set contacts or nobody at `PUT /web/incoming`. Three unanswered attempts in five minutes suppress further rings. Pair, user and recipient limits also apply. A pass issued through `POST /web/voice-pass` requires explicit free access, a named guest and a lifetime from 60 seconds to one day. Revocation or expiry prevents subsequent acceptance. It does not eject someone already in a connected call.
- Ring timeout is 30 seconds. The default setup deadline is 20 seconds. Media samples run every four seconds. The recovery window is 25 seconds. A two-hour free-call ceiling is an engineering default pending product confirmation. Opus sender caps are 36, 20 and 12 kbps, with optional browser jitter targets. Actual negotiated bitrate and FEC behavior need device measurements.
- The Android app targets API 35 with minimum API 34. It uses platform transactional Telecom instead of adding the AndroidX compatibility layer. The local compile used Android 35, cached dependencies, the Compose compiler and existing generated resources. No Firebase classes or release shrinker were exercised. Gradle could not connect to its own loopback daemon. The checked-in download remains the older APK.
- Enable Firebase builds with a matching local `android/app/google-services.json`. Supply `FCM_SERVICE_ACCOUNT_JSON` only to the server through secret management. Web Push needs `WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY` and `WEB_PUSH_SUBJECT`. Registration is session-bound at request time. Push delivery is best effort and requires a valid session for a fresh invitation check. Test token changes, account switching, revocation, cancelled pushes and missed calls on Tecno, Infinix, Xiaomi, Redmi, Samsung, Oppo and Itel.
- Android sign-in now waits for the embedded Privy wallet before returning the handoff code. The server verifies the address. Arbitrary external seed import is unsupported. Test new and returning email and Google users with live Privy before release.
- Voice fallback is an opt-in backend and shared encryption helper. The recipient publishes an RSA public key at `/web/voice-key`. Only a permitted caller after a free missed or network-ended call can fetch the key by call ID. The recipient must have saved the caller. Each call accepts one compact JWE with a user-selected lifetime of 60 seconds to one day. Only the recipient can fetch the ciphertext and acknowledge delivery. Either participant can delete it. The server validates the envelope shape and access policy. Only the client can authenticate and decrypt its contents. No live conversation is recorded. Client key custody, independent key verification, recording controls, durable offline upload queue and playback are outstanding.
- Database cleanup runs on the persistent server and opportunistically during polling. Expired data becomes inaccessible before physical deletion. A serverless-only installation needs scheduled cleanup for guaranteed deletion deadlines and idle-call finalization. Verify retention in backups. Signaling may contain sensitive SDP and ICE candidates. Keep access limited.
- PostgreSQL row locks and state revisions coordinate devices. The integration harness uses PGlite and mocked sessions, push, presence and rate-limiting dependencies. It cannot measure multi-instance contention, real provider throughput, TURN costs or fraud rates. The persistent dispatcher still serializes messages. Benchmark it before scaling.

## Payment and product scope

The public application keeps paid media closed. No amount is inferred from elapsed time or an allowance. The read-only Gateway probe could not reach Circle. A 30-minute call at three-second intervals models 600 Gateway settlement submissions versus 600 off-chain cumulative vouchers and one final escrow settlement after opening. At 1,000 simultaneous calls the Gateway model averages about 333 submissions per second. These are arithmetic estimates. Actual latency, provider limits, costs, signer restrictions, replay safety, refund behavior, settlement after lost connectivity and withdrawal timing remain unmeasured. Follow the repository payment decision and test plan before enabling either rail.

Fiat NGN funding and withdrawals, AI translation, transcription, screening and receptionist functions, conventional telecom interconnection, paid group consultations, subscriptions, commissions, dispute operations, advanced reputation and fraud scoring, and multi-region capacity are outside the working implementation. No provider or partner was provisioned. The existing project restrictions on public legacy payment endpoints and conventional telephone routing remain in place.

## Reproduction

Run from the application repository with its dependencies installed.

```sh
node --test scripts/web.test.ts
bun test --timeout 60000 scripts/web.integration.test.ts
bun run typecheck:web
node node_modules/typescript/bin/tsc --project tsconfig.json --incremental false
node node_modules/vite/bin/vite.js build --configLoader native
node node_modules/vite/bin/vite.js build --configLoader native -c vite.mobile.config.ts
node scripts/payment-load.mjs
node --check public/sw.js
git -c $safe diff --check
```

Both production builds passed with separate temporary output directories. Vite's default loader encountered a parent-directory access restriction. The native loader passed. Rollup reported vendor annotation and large bundle warnings. Kotlin compiled with existing source warnings. For the real browser case, set `NOMINO_BROWSER_PATH` and `NOMINO_PLAYWRIGHT_MODULE` before the Bun integration command. Repeat with `NOMINO_TEST_RELAY_ONLY=1` against a configured relay. Chrome returned `ERR_NETWORK_ACCESS_DENIED` on 127.0.0.1 in this workspace. No live media result can be inferred from the offline suite.

