# Prerequisites and Stage 4 security checklist (spec 12 and 13.3)

Tick state is as of 2026-11-12. Items that need a real host or a deployed contract cannot be ticked from the sandbox.

## 12. Prerequisites

**Accounts and keys**
- [x] Deployer wallet and a separate settler wallet. The settler key exists and lives only in the worker's `.env`; the deployer is the platform deployer. The settler (`0x8b5A7557EE3F4cd5505f47F0281DFFD20F106BC0`) held 20 USDC for gas when last checked (2026-11-17); the worker alerts when it drops below 0.1 USDC.
- [x] Two test wallets with USDC: the diagnostics create and fund throwaway ones on a local chain. Real testnet wallets are yours.
- [x] Secret storage: `.env` is git-ignored (checked by the static diagnostic). Hosting needs a real secret manager.

**Tools**
- [x] Arc Foundry installed (`arc-forge --version` reports 1.7.1-dev, v0.8.0-4, checksum verified).
- [x] Node.js 24.22.2 and a package manager with a lockfile (see open item 4 for Node 26).
- [x] PostgreSQL and Redis run locally in Docker.
- [ ] Two devices on different networks for call testing (needs you).

**Infrastructure (Stage 4)**
- [ ] A domain, a host that keeps WebSockets open, a host with a public IP and UDP for coturn, managed or backed-up PostgreSQL and Redis. Configs are ready in `infra/` but have not been run.

## 13.3 Stage 4 security checklist

- [ ] HTTP redirects to HTTPS; HSTS present. Caddy config written (port 80 only redirects). HSTS is verified on the API in the diagnostics; the redirect needs the real host.
- [x] Cookie flags correct; session rotates at login (diagnostic).
- [ ] CSP active with no `unsafe-inline` for scripts. The edge config has `script-src 'self'` and the diagnostic checks the file; it needs a browser check against the real host, especially the `connect-src` list.
- [ ] TURN reachable over TLS; private ranges denied. The deny list is tested as data (loopback, private, link-local and cloud metadata, IPv4-mapped, NAT64, 6to4, ULA all blocked; public addresses allowed). A live relay attempt to a private address needs a running coturn.
- [x] No secrets in repo, logs or URLs (static scan and log scan).
- [x] Dependency audit reviewed: 8 flagged packages, all inherited from the template's wallet SDKs, none reachable from the server or worker.
- [ ] Contract source verified on the explorer (after deploy).
- [ ] All open items resolved or accepted: see `docs/open-items.md`; items 9, 11 and 12 remain.
