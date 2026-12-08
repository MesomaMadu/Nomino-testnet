# Nomino

Nomino is a browser app for one-to-one voice calls between Nomino IDs or handles. The landing page at `/` opens Privy onboarding at `/app`. After sign-in, username selection and wallet setup, the dashboard is at `/app/dashboard`. Calls, Wallet and Account have dedicated routes at `/app/calls`, `/app/wallet` and `/app/account`.

## Run locally

Use the Bun version in `.bun-version` and Node 24. Install with `bun install --frozen-lockfile`. Run `bun run dev` for Vite or `bun run build` for both production entry points. Vite serves the landing page on port 5173 by default.

For signed-in use, create a local `.env`. Supply `VITE_PRIVY_APP_ID` and the server-only `PRIVY_APP_SECRET`. Enable email or Google login and embedded Ethereum wallets in Privy. Allow the browser origin there and include it in `APP_ORIGINS`. Localhost and 127.0.0.1 on port 5173 are included in development.

The web server uses PostgreSQL and Redis. For the supplied Compose file, set `POSTGRES_PASSWORD` and `REDIS_PASSWORD`, then configure `DATABASE_URL` for the calls database on 127.0.0.1:5432 and `REDIS_URL` for 127.0.0.1:6379 using those passwords. Run `bun run services:up` followed by `bun run server`. Vite forwards same-origin `/api` requests and WebSocket upgrades to the Bun service on port 3001.

## Call a contact

Both people sign in and confirm their rate under Profile. The recipient saves the caller’s Nomino ID or handle in Contacts. Each keeps a browser tab open. The caller reviews the destination and grants microphone access. The recipient’s visible incoming screen acknowledges delivery and offers Accept or Decline. A free contact call enables audio once both peers establish WebRTC. Ending the call stops the microphone and records the outcome. Contacts and blocks bind to internal account IDs so a handle change preserves the relationship.

The Gateway settlement spike is a prerequisite for enabling paid calls. The web server currently admits free contact calls to the active state. A paid invitation cannot activate audio, debit a wallet or report a settlement. Existing pre-v4 contracts, diagnostics and settlement worker remain in the checkout for historical sessions. The v4 web server excludes the legacy payment endpoints. Its normal startup requires no legacy worker or settler key.

## Optional services

Configure `TURN_URLS` and server-only `TURN_SECRET` to offer authenticated relays during connection setup. The Coturn template also requires `TURN_REALM`, `TURN_SESSION_BPS` and `TURN_TOTAL_BPS`. Use measured bandwidth, provision TLS and verify the relay on its actual host. Without TURN, calls can connect on networks that allow direct WebRTC.

To obtain relay settings, use a hosted service that supports Coturn REST shared-secret authentication, or run the supplied [Coturn configuration](infra/coturn/turnserver.conf) on a public relay host. A managed provider supplies its TURN URIs and an HMAC shared secret. For self-hosting, point a DNS name at the relay and generate a secret privately with `openssl rand -hex 32`. Use the same secret for Nomino's `TURN_SECRET` and the relay's `static-auth-secret`. Use the [render script](infra/coturn/render.sh) with an explicit output path to write the private configuration. The provider's API token, static username/password pair and temporary client password are different credential types.

For a relay at the example hostname below with the template's listeners enabled, the Nomino settings would have this shape. Replace the hostname with your actual relay. Supply only transports its operator has enabled.

```dotenv
TURN_URLS=turn:turn.example.com:3478?transport=udp,turn:turn.example.com:3478?transport=tcp,turns:turn.example.com:5349?transport=tcp
TURN_SECRET=
```

For self-hosting, allow the configured UDP/TCP listeners, TLS/TCP listener and UDP relay range (49160–49200 in the template). Install a matching TLS certificate and configure the advertised public IP if the host is behind NAT. A TLS listener on 443 can help on restricted networks when separately provisioned. Restart the relevant services after configuration. To confirm the relay, use two foreground accounts on different networks and check that a selected relay candidate carried bytes and audible speech in both directions. Account's pre-call check receives public STUN settings only. [Coturn manual](https://github.com/coturn/coturn/blob/master/man/man1/turnserver.1) · [WebRTC TURN guide](https://webrtc.org/getting-started/turn-server)

For optional browser notifications, run `bunx --no-install web-push generate-vapid-keys` in a private terminal from this folder. Put the pair in `WEB_PUSH_PUBLIC_KEY` and `WEB_PUSH_PRIVATE_KEY`, and a monitored contact such as `mailto:you@your-domain` in `WEB_PUSH_SUBJECT`. Keep the same key pair across deployments. Use the HTTPS production build, then enable notifications in Account. On iOS, add Nomino to the Home Screen first.

## Checks

- `bun run test:web` tests the ID checksum, normalization, money display and state transitions.
- `bun test scripts/web.integration.test.ts` runs API and signaling tests against embedded PostgreSQL with test-only sessions. Set `NOMINO_BROWSER_PATH` to a Chromium executable and `NOMINO_PLAYWRIGHT_MODULE` to an installed Playwright module to include the two-browser WebRTC test with synthetic microphones.
- To check a real TURN route, configure `TURN_URLS` and `TURN_SECRET` privately, then run the same browser test with `NOMINO_TEST_RELAY_ONLY=1`. Both test browsers require relay candidates and report success only when their selected pairs are relayed, playback advances, and audio bytes increase in both directions. For a relay bound to loopback on the same computer, also set `NOMINO_TEST_LOOPBACK_TURN=1`. These switches apply only to the test browser.
- `bun run typecheck:web` checks the web client, server and shared types.
- `bun run build` produces the two HTML entry points and their assets in `dist/`. CI installs from the lockfile and runs the web checks. Keep `@stripe/stripe-js` installed for Privy’s optional on-ramp dependency.

The active rules are in `.cursor/rules/`. See `docs/ui-flow.md`, `docs/call-flow-spec.md`, `docs/identity-spec.md`, `docs/test-plan.md` and `docs/payment-rail-decision.md` for the v4 specification. Earlier project-status reports describe the pre-v4 escrow implementation.
