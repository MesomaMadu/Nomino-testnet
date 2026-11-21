# calls

A pay-per-second voice calling app on Arc Testnet. Callers lock USDC in an escrow and pay the person they call only for the seconds they talk. Testnet only, no real funds.

Built with [Arc Studio](https://studio.arc.io)

## Status

Testnet build covering the full call path: Sign-in through Privy (Google, or an email code), unique usernames, a one-page setup where you create or import a wallet, a guided checklist for new callers and callees, callee onboarding, budget lock in escrow, ringing only after the lock is verified on chain, WebRTC audio, billing in prepaid blocks with signed vouchers, a live meter during the call, and settlement by a background worker. The escrow is deployed to Arc Testnet. Smart wallets are marked "coming later". Not built yet: a running TURN relay (a configuration file is included, untested) and hosted deployment. The app can be installed to the home screen from a production build.

## Layout

- `src/`: web app (React). Stays at the repository root because the Arc Studio preview runs it from here.
- `apps/server/src/`: HTTPS API and WebSocket server (`http`, `auth`, `signaling`; `metering`, `ledger`, `chain` as they are built).
- `apps/worker/`: settlement worker (claims the highest voucher, then finalizes).
- `packages/shared/src/`: voucher definitions and message schemas used by web and server.
- `contracts/`: Solidity escrow contract and Foundry tests.
- `infra/`: local Postgres and Redis (`compose.yaml`), the relay (TURN) and edge proxy configuration for hosting, and a database backup and restore script. The relay and proxy files have not been run yet.
- `docs/`: how each threat in the specification is covered.

## Tech stack

- React, Vite, TypeScript, Tailwind CSS
- wagmi, viem, Privy (Google sign-in and embedded wallets)
- Node.js server (Fastify, ws), BullMQ worker, PostgreSQL, Redis, browser WebRTC for audio
- Solidity 0.8.28 and Foundry for the escrow contract
- Arc Testnet (chain ID 5042002), USDC

## Development

Prerequisites: [Bun](https://bun.sh), Node.js 24.22 or newer, [Foundry](https://getfoundry.sh) and Docker. [Arc Foundry](https://github.com/circlefin/arc-foundry/releases) (`arc-forge`) is optional; when installed the diagnostics also run the contract tests under Arc's execution rules.

```bash
bun install
bun run services:up   # PostgreSQL and Redis in Docker (reads passwords from .env)
bun run dev           # web app on port 5173
bun run server        # API and call socket on port 3001 (second terminal)
bun run worker        # settlement worker (third terminal)
```

Contracts:

```bash
bun run contracts:build
bun run contracts:test
```

Diagnostics (each starts its own throwaway local chain, database and Redis index, and never touches Arc Testnet):

```bash
bun run diag          # end-to-end: sign-in, lock, ring, bill, settle, attacks, crash recovery
bun run diag:static   # contract tests (standard Foundry and Arc Foundry), spec rule scan, schema, state machine, live stack, dependency audit
bun run load          # load test: many concurrent calls paying every block (LOAD_CALLS=30 by default)
```

### Environment variables

- `DATABASE_URL`, `REDIS_URL`: connections for the server and worker. `POSTGRES_PASSWORD` and `REDIS_PASSWORD` are used by `bun run services:up`.
- `APP_ORIGINS`: comma-separated list of web origins allowed to sign in and open the call socket, for example `https://app.example.com`. Localhost is always allowed outside production.
- `VITE_PRIVY_APP_ID`: the Privy app id (public). `PRIVY_APP_SECRET`: the Privy app secret, used only by the server; never give it a `VITE_` prefix. In the Privy dashboard turn on Google, turn off "Enforce wallet UIs", allow embedded Ethereum wallets, and add every site address (for example the preview address and `http://localhost:5173`) under allowed origins.
- `SERVER_PORT`: port for the call server (default 3001).
- `VITE_CALL_ESCROW_ADDRESS`: address of the deployed escrow contract. Calls stay switched off until it is set.
- `SETTLER_ADDRESS`: public address of the platform settler wallet that callees register.
- `SETTLER_PRIVATE_KEY`: key of that wallet, read only by the worker. Keep it separate from every other key and fund it with gas only.
- `TICK_SECONDS`: billing block length in seconds (default 5).
- `RING_TIMEOUT_MS`, `CONNECT_TIMEOUT_MS`, `PAYMENT_TIMEOUT_MS`, `LOCK_TIMEOUT_MS`, `HEARTBEAT_MS`, `HEARTBEAT_TIMEOUT_MS`, `MISSED_LIMIT`: optional timing overrides (defaults follow the specification).
- `SESSION_IDLE_SECONDS`, `SESSION_ABSOLUTE_SECONDS`, `PG_POOL_MAX`, `METRICS_PORT`, `WORKER_METRICS_PORT`, `OPS_INTERVAL_MS`, `RECONCILE_INTERVAL_MS`, `ESCROW_DEPLOY_BLOCK`, `SETTLER_LOW_BALANCE_UNITS`, `SETTLE_BACKOFF_BASE_MS`, `SETTLE_BACKOFF_MAX_MS`, and the `RL_*` rate-limit settings: optional tuning, with defaults from the specification.
- `TURN_URLS`, `TURN_SECRET`: optional relay server addresses and the shared secret used to hand out short-lived relay credentials. Without them only STUN is offered.
- `VITE_STUN_URLS`: optional comma-separated STUN URLs for WebRTC (a public STUN server is used by default).
- `CHAIN_RPC_URL`: optional RPC override for testing against a local node; the server refuses any chain other than Arc Testnet.
- `RPC_PROXY_BASE_URL`, `RPC_PROXY_TOKEN`, `RPC_PROXY_CHAINS`: optional outside Arc Studio. Provisioned by Arc Studio to reach the chain from the server; a public RPC is used when absent.
