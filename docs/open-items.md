# Open items and how each was settled (spec 15)

Checked on 2026-11-12 unless noted. "Needs the host" means it cannot be settled before a hosting provider is chosen.

| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | Canonical RPC and explorer domain | Settled: `.io` | `eth_chainId` returns `0x4cef52` from `rpc.testnet.arc.io`, `rpc.drpc.testnet.arc.io`, `rpc.quicknode.testnet.arc.io` and `rpc.blockdaemon.testnet.arc.io` (that one gzip-compresses its answer). The explorer at `explorer.testnet.arc.io` answers 200. The legacy `rpc.testnet.arc.network` still answers with the same chain id, and the old explorer host redirects; do not use either. |
| 2 | Compiler version and `evm_version` for Arc | Settled | Arc Foundry v0.8.0-4 (`arc-forge` 1.7.1-dev, checksum verified) compiles the contract with solc 0.8.28 and `evm_version = cancun`. Arc Foundry's own guidance is to keep `evm_version` at or below Arc's, and `cancun` is below both Prague and Osaka, so the Osaka-or-Prague wording does not matter for this contract. All 113 tests pass with `arc-forge test --network arc`. |
| 3 | Latest stable OpenZeppelin 5.x | Settled | npm `latest` for `@openzeppelin/contracts` is 5.6.1, which is the pinned version. |
| 4 | Current Node.js Active LTS | Partly settled | The release index lists v26.13.0 ("Lithium", 2026-10-28) as Active LTS; v24.22.2 is Maintenance LTS. This sandbox only has Node 24, and installing 26 here failed, so everything was tested on 24.22.2. `engines` requires `>=24.22.0`. Run the diagnostics on Node 26 before pinning it for hosting. |
| 5 | Current stable library versions | Settled | Fastify 5.12.8, ws 8.22.1, pg 8.23.1, ioredis 6.0.0 and BullMQ 6.7.1 match npm `latest` and are pinned exactly. viem is pinned at 2.57.5 by the Arc Studio template (latest is 2.57.16, patch releases only). PostgreSQL 18.6 and Redis 8.10.3 run in the local containers. |
| 6 | SIWE utilities | Settled, then superseded | viem 2.57.5 ships the SIWE helpers and the tests exercised them. On 21 November the wallet-signature sign-in was replaced by Google sign-in through Privy (an owner decision), so SIWE is no longer used. |
| 7 | `receiveWithAuthorization` / `permit` on Arc USDC | Settled: both exist | The USDC contract at `0x3600...` answers `DOMAIN_SEPARATOR()`, `PERMIT_TYPEHASH()`, `RECEIVE_WITH_AUTHORIZATION_TYPEHASH()` and `TRANSFER_WITH_AUTHORIZATION_TYPEHASH()` with the standard values, and `decimals()` returns 6. The explorer shows the address as a verified `FiatTokenProxy`, so Circle can upgrade it. Not used by v1. |
| 8 | coturn credential format | Settled | coturn's manual: username `timestamp:user`, password `base64(HMAC-SHA1(secret, username))`. `apps/server/src/signaling/turn.ts` does exactly this and the diagnostic recomputes it. |
| 9 | Circle user-controlled wallets: contract execution on `ARC-TESTNET` | Open | Not checked; Path B (Circle email wallet) is undecided. Resolve before choosing it. |
| 10 | Database throughput | Measured | 3,000 conditional voucher writes in 0.4 s on 20 connections (about 7,500 per second, p95 5 ms) on this machine, against the spec example of 200 per second. `bun run load` drives whole calls end to end. Re-measure on the hosted database. |
| 11 | UDP support at the host | Needs the host | |
| 12 | Backup and restore at the host | Needs the host | `infra/backup.sh` is the tested reference: the diagnostic backs up the dev database, restores it into a new one and compares row counts. |
| 13 | Gas used by `claim` and `finalize` | Measured locally | About 101,000 and 55,000 gas on a local chain with Arc's chain id; at the 20 Gwei floor that is about 0.0020 and 0.0011 USDC. Measure again on Arc Testnet after deploy, because Arc's gas schedule is not reproduced locally. |

## Two things found by running on Arc's execution rules

Running the tests with `arc-forge --network arc` (the specification's command) failed four tests that pass on standard Foundry. None was a contract defect; both were test set-up assumptions that do not hold on Arc:

- The account at the USDC address can already hold chain state in its low storage slots, so a test token etched there must clear them first.
- The invariant runner's default sender is a blocked address on Arc, so invariant tests name their own sender.

## Not in scope, required before real money

Legal advice on telecom licensing, money transmission and identity checks for the operating country; a professional contract audit; mainnet configuration, which needs a new specification.
