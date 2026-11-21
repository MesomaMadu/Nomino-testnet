# Threat model coverage (specification section 11)

Each row names the defence in the code and the diagnostic check that exercises it.
`diag` is `bun run diag` (end to end on a local Arc-compatible chain). `static` is `bun run diag:static`.

| Threat | Defence in the code | Evidence |
|---|---|---|
| Eavesdropping, man-in-the-middle | TLS at the edge, HSTS on every response, WebRTC media encryption | diag: HSTS on every response. static: Caddyfile HSTS and automatic certificates. TLS itself needs the hosted stage. |
| Forged or stolen sign-in (Privy access token) | Token verified locally: ES256 only, issuer, audience = the app id, expiry; refused: wrong audience, wrong issuer, expired, wrong key, algorithm swap, tampered body; the wallet comes from Privy, never from the browser | diag: token rules and wallet-linking rules (`scripts/diag/conformance.ts`, `identity.ts`); static: Privy checks |
| Username impersonation | Lowercase ASCII only (no look-alike letters), reserved names and prefixes blocked, names that look like addresses blocked, one name per account, unique at the database | diag: username rules and an eight-way simultaneous claim |
| Session theft, cross-site requests | `__Host-sid` cookie, SameSite=Strict, Origin check on every non-GET, CSP | diag: cookie attributes, foreign origin refused, CORS and preflight. static: CSP in the edge config. |
| Cross-site WebSocket hijacking | Origin and session checked before the upgrade | diag: upgrade without session refused. static: handleUpgrade after authentication. |
| Replayed vouchers | Typed-data domain, session id, cumulative amount, contract rejects `cumulative <= claimed` | diag: replay refused and pays nothing. static: contract tests (86). |
| Forged vouchers | Signature recovered locally and compared to the payer; contract checks again | diag: wrong signer, high-s twin, callee-sent voucher refused. |
| Over-spending across parallel calls | Budget locked on chain before ringing, one active call per payer | diag: lock verified from chain data, second call refused. |
| Caller stops paying mid-call | Prepaid blocks, two missed deadlines end the call | diag: missed payments end the call and settle what was signed. |
| Caller dishonest about time | Server monotonic clock only | static: no client time on the billing path. diag: ticks follow the server schedule. |
| Callee overcharging | Rate fixed in the terms; the app signs only `rate x TICK x seq` | static: client voucher check cases. diag: server asks the exact amount. |
| Server crash before settlement | Highest voucher stored first, recovery on boot, `reclaim` after expiry + grace | diag: crash mid-call settles; unsettled call reclaimed by the payer after the clock passes expiry + grace. |
| Stolen settler key | Settler wallet only holds gas; the worker can only send claim and finalize | static: worker sends nothing else. Contract: claim pays only the payee. |
| Third party closes a session early | `finalize` only by payee or settler | contract tests. |
| Blocklisted party blocking the other | Separate payout and refund functions | contract tests (blocklist model). |
| Contract holding unexpected funds | No logic on `balanceOf` | static: rule scan. contract tests: donations change nothing. |
| Open TURN relay abuse | Short-lived HMAC credentials, deny list for private and special ranges | diag: credentials verified. static: deny list blocks loopback, private, link-local, IPv4-mapped. |
| Spam calls, denial of service | Auth first, per-account and per-pair limits, 4 KB frames, message-rate and backpressure limits | diag: limits trigger; oversize, flood and silent sockets closed. |
| Malicious dependency | Lockfile, exact pins, audit | static: pins checked; the audit's 8 findings are all in unused template libraries. |
| Phishing, blind signing | Typed data only, escrow address, chain and source link shown with every prompt | static: no `eth_sign` or `personal_sign`, facts component on every prompt screen. |
| Peer IP exposure | Optional relay-only mode that never falls back to a direct path | static: relay-only policy and no-fallback guard. Needs a running TURN server to exercise. |
| Dropped transactions (fee below minimum) | `maxFeePerGas` is at least 20 Gwei | diag: fee fields of the real claim and finalize transactions. |
