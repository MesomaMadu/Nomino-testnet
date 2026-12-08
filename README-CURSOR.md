# Nomino – Cursor rules pack (v4 DRAFT)

Unzip into the ROOT of your monorepo. You get:

- `.cursor/rules/*.mdc`  – rules Cursor applies automatically (three always-on, the rest attach by file glob)
- `docs/*.md`            – specs the rules point to (call flow, escrow/vouchers, UI flow, test plan, payment rail)
- `docs/CHANGELOG-v3.md`, `docs/CHANGELOG-v4.md` – what changed and why
- `docs/identity-spec.md` + `.cursor/rules/05-identity.mdc` – DRAFT Nomino ID (generated, dialable identity)
- `docs/conference-spec.md` + `.cursor/rules/80-conference.mdc` – DRAFT conference calls (host pays each attendee, one room budget, Gateway first)
- `AGENTS.md`            – short entry point for agents

## After unzipping
1. The `globs:` lines match by file or folder NAME fragments (`*call*`, `*signal*`, `*escrow*`, `*voucher*`, `*push*`, `*pwa*`, `*contact*` ...), plus `**/*.sol` and `**/contracts/**`, so they work without knowing your folder layout. If a rule fails to attach (or attaches too often), run `tree -I node_modules -L 3`, then tighten the `globs:` line to your real paths. The three always-on rules (00, 50, 60) need no globs.
2. All numbers (timers, tick length, rate, limits) live in ONE config file in your code
   (`config/call.ts` for server/app, `Config.sol` constants for contracts).
   The table in `docs/call-flow-spec.md` is the ONLY written reference for default values.
   Rules mention config NAMES only, so numbers cannot drift between files.
3. Coturn options were checked against public docs; still run `turnserver --help` on your version.
4. Items marked "reported" in `15-arc-chain.mdc` come from user issue reports, not official docs. Verify them on Arc mainnet.
5. Circle facts (Gateway, Paymaster, Gas Station) were checked against Circle developer docs on 2026-11-23. Limits change: re-check before relying on them.
6. Keep `@stripe/stripe-js` in `package.json`. `vite build` fails without it (optional Privy on-ramp peer). CI must run a production build.

## Order of work (matches rules/60-scope-roadmap.mdc)
0. One-day, time-boxed Nanopayments spike (docs/payment-rail-decision.md). Gateway is the chosen first rail (decision 2026-11-24); the spike confirms it. Runs in parallel with step 1. If it fails, step 2 falls back to the custom escrow.
1. Call state machine + ring/presence (docs/call-flow-spec.md)
2. Escrow + cumulative vouchers (docs/escrow-voucher-spec.md), unless the spike says use Gateway
3. Coturn hardening
4. Incoming-call reliability decision (in-app only vs native wrapper)
5. Creator paid links on the website
6. Then the features in `70-features.mdc`
7. Conference calls (DRAFT): only after the spike result and a working 1:1 call. Build in the mobile app first (simplified UI); web/desktop adds advanced controls later.
