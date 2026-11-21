/**
 * Diagnostic 2: contract, specification and environment audit.
 *  A. contract test suite   B. on-chain vs shared-code parity   C. spec rule scan (R1-R23)
 *  D. database schema vs spec 8.2   E. live dev stack through the preview path
 *  F. services and dependency audit
 * Run: bun run diag:static    (about 3 minutes; the dev server and worker must be running for E)
 */
import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import pg from 'pg'
import { Redis } from 'ioredis'
import WebSocket from 'ws'
import { hashTypedData, keccak256, parseEventLogs, toHex, type Address, type Hex } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { callEscrowAbi } from '../src/abi/callEscrow.ts'
import {
  GRACE_SECONDS, MAX_BUDGET, MAX_DURATION_SECONDS, MIN_BUDGET, deriveSessionId, voucherTypedData,
} from '../packages/shared/src/voucher.ts'
import { USDC, deployEscrow, escrow, escrowAbi, etchUsdc, fund, mockAbi, pub, setupChain, teardown, walletFor } from './diag/harness.ts'
import { check, mine, summary, units } from './diag/flows.ts'
import { Client } from './diag/harness.ts'

const sh = (cmd: string, args: string[], opts: { env?: Record<string, string>; timeout?: number } = {}) =>
  spawnSync(cmd, args, { encoding: 'utf8', timeout: opts.timeout ?? 60_000, env: { ...process.env, ...opts.env } })

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (['node_modules', 'out', 'cache', 'lib', '.git'].includes(name)) continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}
const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

try {
  // ------------------------------------------------------------ A. contract tests
  console.log('-- A. contract test suite (invariant depth reduced for speed)')
  const env = { FOUNDRY_INVARIANT_RUNS: '64', FOUNDRY_INVARIANT_DEPTH: '64', PATH: `${process.env.HOME ?? ''}/.local/bin:${process.env.PATH ?? ''}` }
  const countOf = (out: string) => /(\d+) tests passed, (\d+) failed, (\d+) skipped/.exec(out)
  // Upstream Foundry first, then Arc Foundry with Arc's own execution rules (the specification's command).
  const std = sh('forge', ['test', '--match-path', 'contracts/test/CallEscrow.*'], { timeout: 280_000, env })
  const ms = countOf(std.stdout)
  check(`all contract tests pass on standard Foundry (${ms ? ms[1] : '?'} run)`, Boolean(ms) && ms![2] === '0' && Number(ms![1]) >= 100, std.stdout.slice(-300))
  const hasArc = sh('arc-forge', ['--version'], { env }).status === 0
  if (hasArc) {
    const arc = sh('arc-forge', ['test', '--network', 'arc', '--match-path', 'contracts/test/CallEscrow.*'], { timeout: 280_000, env })
    const ma = countOf(arc.stdout)
    check(`all contract tests pass under Arc's execution rules: arc-forge test --network arc (${ma ? ma[1] : '?'} run)`, Boolean(ma) && ma![2] === '0' && Number(ma![1]) >= 100, arc.stdout.slice(-400))
  } else {
    console.log('   (arc-forge is not installed here; only standard Foundry was run)')
  }

  // ------------------------------------------------------------ B. parity with the compiled contract
  console.log('\n-- B. shared code matches the compiled contract')
  await setupChain()
  const read = <T>(fn: string, args: unknown[] = []) =>
    pub.readContract({ address: escrow, abi: escrowAbi, functionName: fn, args }) as Promise<T>
  check('MIN_BUDGET matches', (await read<bigint>('MIN_BUDGET')) === MIN_BUDGET)
  check('MAX_BUDGET matches', (await read<bigint>('MAX_BUDGET')) === MAX_BUDGET)
  check('MAX_DURATION matches', Number(await read<bigint>('MAX_DURATION')) === MAX_DURATION_SECONDS)
  check('GRACE matches', Number(await read<bigint>('GRACE')) === GRACE_SECONDS)
  check('USDC constant is the Arc USDC interface', (await read<Address>('USDC')).toLowerCase() === USDC)
  check('voucher type hash matches the spec string', (await read<Hex>('VOUCHER_TYPEHASH')) === keccak256(toHex('Voucher(bytes32 sessionId,uint256 cumulativeAmount)')))
  const sid = keccak256(toHex('probe'))
  const typed = voucherTypedData(escrow, sid, 123_456n)
  check('EIP-712 digest from the browser/server code equals the contract digest', (await read<Hex>('voucherDigest', [sid, 123_456n])) === hashTypedData(typed))
  check('ABI file used by the web app and server equals the compiled ABI', JSON.stringify(callEscrowAbi) === JSON.stringify(escrowAbi))

  const payer = new Client()
  await fund(payer.address, units(5))
  await mine(await payer.wallet.writeContract({ address: USDC, abi: mockAbi, functionName: 'approve', args: [escrow, units(2)] }))
  const salt: Hex = `0x${'ab'.repeat(32)}`
  const latest = (await pub.getBlock()).timestamp
  const openHash = await payer.wallet.writeContract({
    address: escrow, abi: escrowAbi, functionName: 'openSession',
    args: [salt, privateKeyToAccount(generatePrivateKey()).address, units(2), latest + 600n],
  })
  const receipt = await mine(openHash)
  const opened = parseEventLogs({ abi: callEscrowAbi, logs: receipt.logs, eventName: 'SessionOpened' })[0]
  check('session id derived in shared code equals the id the contract emits', opened?.args.id === deriveSessionId(payer.address, salt))
  const allowanceLeft = (await pub.readContract({ address: USDC, abi: mockAbi, functionName: 'allowance', args: [payer.address, escrow] })) as bigint
  check('exact-amount approval is fully consumed by the lock (R11)', allowanceLeft === 0n)

  await etchUsdc(18)
  let refused = false
  try {
    await deployEscrow()
  } catch {
    refused = true
  }
  check('constructor refuses a token that is not 6 decimals (R13)', refused)
  void walletFor

  // ------------------------------------------------------------ C. specification rule scan
  console.log('\n-- C. specification rules checked against the source')
  const files = ['src', 'apps', 'packages', 'scripts', 'contracts'].flatMap((d) => (existsSync(d) ? walk(d) : []))
  const read1 = (f: string) => readFileSync(f, 'utf8')
  const sol = strip(read1('contracts/CallEscrow.sol'))
  check('R14: no selfdestruct, delegatecall, receive or fallback in the contract', !/selfdestruct|delegatecall|\breceive\s*\(|\bfallback\s*\(|\bassembly\b/.test(sol))
  check('R15: no logic on balanceOf(address(this))', !/balanceOf\s*\(\s*address\s*\(\s*this\s*\)\s*\)/.test(sol))
  check('R16: no PREVRANDAO / difficulty / blockhash randomness', !/prevrandao|block\.difficulty|blockhash/i.test(sol))
  check('R12: no owner, admin, pause or upgrade hooks', !/Ownable|AccessControl|Pausable|Upgradeable|onlyOwner|initialize\s*\(/.test(sol))
  const server = files.filter((f) => /^(apps|packages)\/.*\.ts$/.test(f))
  const serverSrc = server.map((f) => [f, strip(read1(f))] as const)
  const bad = (re: RegExp) => serverSrc.filter(([, s]) => re.test(s)).map(([f]) => f)
  check('R5: no floating point or 18-decimal helpers on money paths', bad(/parseFloat|parseEther|parseUnits|formatUnits|\.toFixed\(/).length === 0, bad(/parseFloat|parseEther|parseUnits|formatUnits|\.toFixed\(/).join(','))
  check('R19: worker never sends below 20 Gwei', /parseGwei\('20'\)/.test(read1('apps/worker/src/settle.ts')))
  check('R20: call path only enqueues settlement; chain writes live in the worker', bad(/writeContract|sendTransaction/).every((f) => f.startsWith('apps/worker/')))
  check('R21: settler private key is read only by the worker', bad(/SETTLER_PRIVATE_KEY/).every((f) => f.startsWith('apps/worker/')))
  const keyLiterals = files.filter((f) => !/^contracts\/test|^scripts\/diag|node_modules/.test(f) && /\.(ts|tsx|sol|json|md)$/.test(f) && /(private_?key|secret)\s*[:=]\s*['"`]0x[0-9a-fA-F]{64}/i.test(read1(f)))
  check('R21: no private key literal anywhere in the repository', keyLiterals.length === 0, keyLiterals.join(','))
  const gi = existsSync('.gitignore') ? read1('.gitignore') : ''
  check('R21: .env and recovery files are git-ignored', /^\.env$/m.test(gi) && /recovery_file/.test(gi))
  const mainnet = files.filter((f) => !/onchain-facts|diagnostics|\.md$/.test(f) && /rpc\.mainnet\.arc\.io|mainnet\.arc/i.test(read1(f)))
  check('R23: no mainnet address, key or RPC configured in code', mainnet.length === 0, mainnet.join(','))
  const routes = read1('apps/server/src/http/routes.ts')
  const writes = [...routes.matchAll(/app\.(post|put)\(\s*'([^']+)'([^\n]*)/g)]
  const unschemed = writes.filter((w) => !/schema:/.test(w[3]) && !['/auth/logout', '/ws-ticket'].includes(w[2])).map((w) => w[2])
  check('R17: every route with a body has a strict schema', unschemed.length === 0, unschemed.join(','))
  check('R17: unknown fields rejected, not stripped (removeAdditional false)', /removeAdditional:\s*false/.test(routes))
  const schemas = read1('apps/server/src/http/schemas.ts')
  check('R17: every body schema forbids additional properties', (schemas.match(/additionalProperties: false/g) ?? []).length >= (schemas.match(/type: 'object'/g) ?? []).length)
  check('R22: lockfile present', existsSync('bun.lock'))
  const pkg = JSON.parse(read1('package.json')) as { dependencies: Record<string, string>; devDependencies: Record<string, string> }
  const mine2 = ['fastify', 'pg', 'ioredis', 'bullmq', 'ws', 'zod'] as const
  check('R22/8.1: server dependencies are pinned to exact versions', mine2.every((k) => /^\d+\.\d+\.\d+$/.test(pkg.dependencies[k] ?? '')))
  check('R1/R2: HSTS on every response; cookie is __Host-sid, HttpOnly, Secure, SameSite=Strict', /strict-transport-security/.test(routes) && /HttpOnly; Secure; SameSite=Strict; Path=\//.test(routes) && /'__Host-sid'/.test(read1('apps/server/src/config.ts')))
  check('R3: WebSocket upgrade authenticates before handleUpgrade', read1('apps/server/src/index.ts').indexOf('getSession') < read1('apps/server/src/index.ts').indexOf('handleUpgrade'))
  const mstr = strip(read1('apps/server/src/metering/index.ts'))
  check('6.4: voucher path follows the five steps in order', ['invalid-state', 'not-the-payer', 'unexpected-voucher', 'wrong-amount', 'bad-signature', 'stale-voucher'].map((c) => mstr.indexOf(c)).every((v, i, a) => v > -1 && (i === 0 || v > a[i - 1])))
  check('6.4: voucher check makes no network call', !/chainClient|readContract|fetch\(/.test(strip(read1('apps/server/src/metering/vouchers.ts'))))

  // ------------------------------------------------------------ C2. sections 8.3 to 8.6 as code
  console.log('\n-- C2. protocol, parameters and states (spec 8.3 to 8.6)')
  const { config: cfgS } = await import('../apps/server/src/config.ts')
  check('8.4: frames capped at 4 KB, ping every 5 s, close after 15 s without a pong', cfgS.maxMessageBytes === 4096 && cfgS.heartbeatMs === 5000 && cfgS.heartbeatTimeoutMs === 15000)
  check('8.6: TICK 5 s, DEADLINE 2 s, MISSED_LIMIT 2, ring timeout 30 s, minimum budget 2 blocks', cfgS.tickSeconds === 5 && cfgS.paymentTimeoutMs === 2000 && cfgS.missedLimit === 2 && cfgS.ringTimeoutMs === 30000 && cfgS.minBudgetBlocks === 2)
  const privySrc = strip(read1('apps/server/src/auth/privy.ts'))
  check('8.3 (changed to Privy): the access token is verified locally as ES256 with issuer, audience and expiry', /algorithms:\s*\['ES256'\]/.test(privySrc) && /issuer:\s*'privy\.io'/.test(privySrc) && /audience:\s*appId/.test(privySrc))
  check('8.3 (changed to Privy): the wallet address comes from Privy, never from the browser', /getPrivyWallets/.test(strip(read1('apps/server/src/http/routes.ts'))) && /wallet-not-yours/.test(strip(read1('apps/server/src/http/routes.ts'))))
  const { clientMessage, CALL_STATES } = await import('../packages/shared/src/schemas.ts')
  const id = '11111111-1111-1111-1111-111111111111'
  const accepts = [
    { t: 'call.cancel', callId: id }, { t: 'call.accept', callId: id }, { t: 'call.decline', callId: id }, { t: 'call.end', callId: id },
    { t: 'rtc.offer', callId: id, sdp: 'v=0' }, { t: 'rtc.answer', callId: id, sdp: 'v=0' },
    { t: 'rtc.ice', callId: id, candidate: { candidate: 'candidate:1 1 udp 1 1.1.1.1 1 typ host' } },
    { t: 'media.connected', callId: id },
    { t: 'voucher', callId: id, seq: 1, cumulative: '100', sig: `0x${'a'.repeat(130)}` },
  ]
  check('8.4: the nine client message types validate', accepts.every((m) => clientMessage.safeParse(m).success))
  check('8.4: unknown fields, the old types and oversized SDP are rejected', [
    { ...accepts[0], extra: 1 }, { t: 'call', to: '0x0' }, { t: 'hangup', callId: id }, { t: 'sdp', callId: id, kind: 'offer', sdp: 'x' },
    { t: 'rtc.offer', callId: id, sdp: 'x'.repeat(3001) }, { ...accepts[8], cumulative: '1.5' }, { ...accepts[8], seq: 0 },
  ].every((m) => !clientMessage.safeParse(m).success))
  check('8.5: all thirteen call states exist', ['CREATED', 'AWAITING_LOCK', 'RINGING', 'CONNECTING', 'ACTIVE', 'ENDING', 'DECLINED', 'MISSED', 'CANCELLED', 'FAILED', 'EXPIRED', 'SETTLING', 'SETTLED'].every((x) => (CALL_STATES as readonly string[]).includes(x)) && CALL_STATES.length === 13)
  const callsSrc = strip(read1('apps/server/src/signaling/calls.ts'))
  check('8.5: every stopping state is reachable from the code', ['DECLINED', 'MISSED', 'CANCELLED', 'FAILED', 'EXPIRED', 'ENDING'].every((x) => callsSrc.includes(`'${x}'`)))
  check('8.5: state only changes through the logged conditional transition', !/update calls set state/i.test(callsSrc + strip(read1('apps/server/src/metering/index.ts'))) && /call_events/.test(read1('apps/server/src/ledger/calls.ts')))
  const { checkVoucherRequest } = await import('../src/lib/voucherCheck.ts')
  const T = { ratePerSecond: 50_000n, blockSeconds: 5, budget: 5_000_000n }
  const ok = (seq: number, due: string, last: number, el: number) => checkVoucherRequest(T, { seq, due }, { lastPaidSeq: last, elapsedSeconds: el })
  check('7: client signs the exact amount for the next block', ok(1, '250000', 0, 0) === null && ok(3, '750000', 2, 10) === null)
  check('7: client catches up over a missed block with a later cumulative voucher', ok(3, '750000', 1, 10) === null)
  check('7: client refuses a wrong amount, a replay, an over-budget amount and a malformed one', ok(1, '250001', 0, 0) !== null && ok(2, '500000', 2, 10) !== null && ok(21, '5250000', 0, 100) !== null && ok(1, '2.5e5', 0, 0) !== null)
  check('7: client refuses blocks far ahead of the call clock but tolerates 2 s of jitter', ok(4, '1000000', 3, 3) !== null && ok(2, '500000', 1, 3.2) === null)

  // ------------------------------------------------------------ C3. spec 8.7 to 8.11
  console.log('\n-- C3. settlement, chain access, operations and edge (spec 8.7 to 8.11)')
  const { config: conf } = await import('../apps/server/src/config.ts')
  const settleSrc = strip(read1('apps/worker/src/settle.ts'))
  const workerSrc = strip(read1('apps/worker/src/index.ts'))
  const opsSrc = strip(read1('apps/worker/src/ops.ts'))
  const indexerSrc = strip(read1('apps/worker/src/indexer.ts'))
  const clientSrc = strip(read1('apps/server/src/chain/client.ts'))
  const appFiles = files.filter((f) => f.startsWith('apps/') && f.endsWith('.ts'))
  const appSrc = appFiles.map((f) => strip(read1(f))).join('\n')
  check('8.7: queue concurrency is 1, so one settler account never collides on nonces', /concurrency:\s*1\b/.test(workerSrc))
  check('8.7: claim is sent before finalize', settleSrc.indexOf("send('claim'") > -1 && settleSrc.indexOf("send('claim'") < settleSrc.indexOf("send('finalize'"))
  check('8.7: every write is simulated first and its own event is verified', settleSrc.indexOf('simulateContract') > -1 && settleSrc.indexOf('simulateContract') < settleSrc.indexOf('writeContract') && /parseEventLogs/.test(settleSrc))
  check('8.7: max fee = max(estimate, 20 Gwei), priority fee 0, gas limit = estimate + 20%', /parseGwei\('20'\)/.test(settleSrc) && /maxPriorityFeePerGas:\s*0n/.test(settleSrc) && conf.settle.gasMarginPercent === 20n)
  check('8.7: retries back off exponentially to a cap and reverts are classified', /backoffStrategy/.test(workerSrc) && /2 \*\* /.test(workerSrc) && /classify/.test(workerSrc) && conf.settle.backoffMaxMs > conf.settle.backoffBaseMs)
  check('8.7: the job id is derived from the session id (settle-{sessionId})', /settle-\$\{sessionId\}/.test(strip(read1('apps/server/src/ledger/queue.ts'))))
  check('8.7: reclaim is the fallback: the worker alerts on it and the app offers the button', /reclaim_available/.test(opsSrc) && /reclaim/.test(read1('src/components/HistoryCard.tsx')))
  check('8.7: settler balance is watched with a low-balance alert', /settler_balance_low/.test(opsSrc) && conf.settlerLowBalanceUnits > 0n)
  const { arcTestnet } = await import('viem/chains')
  const hosts = arcTestnet.rpcUrls.default.http.map((u) => new URL(u).host)
  check(
    '8.8: viem built-in chain matches spec 2.1 (id 5042002, native USDC with 18 decimals, primary and three alternate RPCs)',
    arcTestnet.id === 5042002 && arcTestnet.nativeCurrency.symbol === 'USDC' && arcTestnet.nativeCurrency.decimals === 18 &&
      hosts[0] === 'rpc.testnet.arc.io' &&
      ['rpc.blockdaemon.testnet.arc.io', 'rpc.drpc.testnet.arc.io', 'rpc.quicknode.testnet.arc.io'].every((h) => hosts.includes(h)),
    hosts.join(','),
  )
  const saved = { c: process.env.CHAIN_RPC_URL, b: process.env.RPC_PROXY_BASE_URL }
  delete process.env.CHAIN_RPC_URL
  delete process.env.RPC_PROXY_BASE_URL
  const { rpcUrls } = await import('../apps/server/src/chain/client.ts')
  const list = rpcUrls()
  process.env.CHAIN_RPC_URL = 'http://127.0.0.1:1'
  const overridden = rpcUrls()
  if (saved.c === undefined) delete process.env.CHAIN_RPC_URL; else process.env.CHAIN_RPC_URL = saved.c
  if (saved.b !== undefined) process.env.RPC_PROXY_BASE_URL = saved.b
  check('8.8: RPC resilience: primary first then the alternates, with retry and fallback', list.length === 4 && list[0] === 'https://rpc.testnet.arc.io' && /fallback\(/.test(clientSrc) && /retryCount/.test(clientSrc))
  check('8.8: a local test node override is a single endpoint and still goes through the chain-id check', overridden.length === 1 && /assertArcTestnet/.test(clientSrc))
  check('8.8: events come from polling a persisted cursor, never from a subscription', /chain_cursor/.test(indexerSrc) && !/watchContractEvent|watchEvent|eth_subscribe|webSocket\(/.test(appSrc))
  check('8.8: only the escrow events are indexed (no USDC Transfer logs)', ['SessionOpened', 'Claimed', 'Finalized', 'Reclaimed', 'SettlerSet'].every((e) => indexerSrc.includes(e)) && !/Transfer/.test(indexerSrc))
  check('8.8: ordering is by block number and log index, never block.timestamp', /blockNumber/.test(indexerSrc) && !/\.timestamp/.test(indexerSrc))
  check('8.8: cold start is bounded (deployment block or a 5,000 block lookback; batches of 2,000)', conf.indexer.lookbackBlocks === 5000n && conf.indexer.batchBlocks === 2000n && /lookbackStart/.test(indexerSrc))
  check('8.8/R5: no hand-written 10^12 rescale; gas is converted for display through the helpers', !/10n \*\* 12n|1e12|1_000_000_000_000n/.test(appSrc) && /gasTokenToUsdc/.test(settleSrc))
  check('8.9: the PostgreSQL pool size is a setting', /max:\s*config\.pgPoolMax/.test(strip(read1('apps/server/src/db/index.ts'))))
  const pkgScripts = (JSON.parse(read1('package.json')) as { scripts: Record<string, string> }).scripts
  check('server and worker start on Node with the alias loader (they import the generated onchain-money module)', ['server', 'worker'].every((n) => /--import \.\/scripts\/register-alias\.ts/.test(pkgScripts[n] ?? '')))
  check('8.10: all logging goes through the structured logger', !/console\.(log|error|warn|info)/.test(appSrc))
  const { redact } = await import('../apps/server/src/log.ts')
  const red = JSON.stringify(redact({ cookie: 'a', headers: { authorization: 'b' }, nested: { private_key: 'c', fine: 1 }, msg: 'GET /x?_rpc_token=abc123 Bearer tok.en', sig: 'd' }))
  check('8.10: the logger redacts sensitive fields and scrubs tokens inside text', !/"a"|"b"|"c"|"d"|abc123|tok\.en/.test(red) && red.includes('"fine":1'), red)
  check('8.10: sessions last 30 minutes idle and 12 hours absolute by default', conf.sessionIdleSeconds === 1800 && conf.sessionAbsoluteSeconds === 43200)
  const routesSrc = strip(read1('apps/server/src/http/routes.ts'))
  check('8.10: rate limits cover /auth, POST /calls and ring attempts', /rateLimited\('auth'/.test(routesSrc) && /rateLimited\('calls'/.test(routesSrc) && /ring-pair/.test(routesSrc) && /ring-callee/.test(routesSrc))
  check('8.10: headers: Permissions-Policy limits the microphone to self; CSP, Referrer-Policy, nosniff, HSTS', /microphone=\(self\)/.test(routesSrc) && /content-security-policy/.test(routesSrc) && /referrer-policy/.test(routesSrc) && /nosniff/.test(routesSrc) && /strict-transport-security/.test(routesSrc))
  const caddy = read1('infra/proxy/Caddyfile')
  const cspLine = caddy.split('\n').find((l) => l.includes('Content-Security-Policy')) ?? ''
  const scriptSrc = /script-src ([^;]*)/.exec(cspLine)?.[1] ?? ''
  check('8.10: edge config sends HSTS and a CSP whose script-src has no unsafe-inline or unsafe-eval', /Strict-Transport-Security/.test(caddy) && scriptSrc === "'self'" && /Permissions-Policy "microphone=\(self\)/.test(caddy))
  const turnConf = read1('infra/coturn/turnserver.conf')
  check('8.10: TURN uses short-lived secrets, TLS only, and denies private and special ranges', /^use-auth-secret/m.test(turnConf) && /^no-udp/m.test(turnConf) && /denied-peer-ip=10\./.test(turnConf) && /denied-peer-ip=127\./.test(turnConf) && /denied-peer-ip=192\.168\./.test(turnConf) && /denied-peer-ip=169\.254\./.test(turnConf))
  const metricsSrc = read1('apps/server/src/metrics.ts')
  const metricNames = ['calls_active', 'calls_ended_total', 'voucher_latency_seconds', 'voucher_rejections_total', 'ws_connections', 'ws_drops_total', 'settle_queue_waiting', 'settle_queue_oldest_age_seconds', 'settle_failures_total', 'settler_balance_usdc', 'rpc_requests_total', 'indexer_lag_blocks']
  check('8.11: every metric the spec lists is defined', metricNames.every((n) => metricsSrc.includes(`describe('${n}'`)))
  const alertNames = ['settlement_failing', 'settlement_overdue', 'reclaim_available', 'settler_balance_low', 'indexer_lag_high', 'voucher_rejections_spike', 'reconcile_mismatch']
  check('8.11: every alert the spec lists exists', alertNames.every((n) => appSrc.includes(`'${n}'`)))
  check('8.11: reconciliation is scheduled and compares on-chain claimed with the stored highest voucher', /reconcileIntervalMs/.test(workerSrc) && /onchain\.claimed !== stored/.test(opsSrc))
  const mx = await import('../apps/server/src/metrics.ts')
  mx.inc('t_counter', { a: 'x' }, 2)
  mx.setGauge('t_gauge', 7)
  mx.observe('t_hist', 0.2)
  const text = mx.render()
  check('8.11: the metrics endpoint emits valid Prometheus text', /t_counter\{a="x"\} 2/.test(text) && /t_gauge 7/.test(text) && /t_hist_bucket\{le="0\.25"\} 1/.test(text) && /t_hist_count 1/.test(text))

  // ------------------------------------------------------------ C4. spec 9, 10 and 11
  console.log('\n-- C4. WebRTC, TURN, HTTPS, onboarding and the threat model (spec 9 to 11)')
  const webFiles = files.filter((f) => f.startsWith('src/') && /\.(ts|tsx)$/.test(f) && !/onchain-(money|facts|wait)\.ts$|src\/abi\//.test(f))
  const webSrc = webFiles.map((f) => [f, strip(read1(f))] as const)
  const webAll = webSrc.map(([, t]) => t).join('\n')
  const callCard = strip(read1('src/components/CallCard.tsx'))
  const useCallSrc = strip(read1('src/hooks/useCall.ts'))
  // 9.1
  check('9.1: the microphone is only requested on a secure page, and the app says so otherwise', /isSecureContext/.test(callCard) && /isSecureContext/.test(strip(read1('src/components/OnboardingCard.tsx'))))
  check('9.1: ICE uses public STUN plus TURN over TLS, and relay-only forces iceTransportPolicy relay without a direct fallback', /iceTransportPolicy:\s*relayOnlyRef\.current \? 'relay' : 'all'/.test(useCallSrc) && /hasRelay/.test(useCallSrc) && /turns?:/.test(strip(read1('apps/server/src/signaling/turn.ts'))) && conf.stunUrls.length > 0)
  // 9.2
  const turnConfFile = read1('infra/coturn/turnserver.conf')
  const confLines = turnConfFile.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  const specMinimum = [
    'use-auth-secret', 'lt-cred-mech', 'no-multicast-peers',
    'denied-peer-ip=0.0.0.0-0.255.255.255', 'denied-peer-ip=10.0.0.0-10.255.255.255', 'denied-peer-ip=127.0.0.0-127.255.255.255',
    'denied-peer-ip=169.254.0.0-169.254.255.255', 'denied-peer-ip=172.16.0.0-172.31.255.255', 'denied-peer-ip=192.168.0.0-192.168.255.255',
    'denied-peer-ip=::1', 'denied-peer-ip=::ffff:0.0.0.0-::ffff:255.255.255.255',
  ]
  const missing = specMinimum.filter((l) => !confLines.includes(l))
  check('9.2: the coturn config contains every line of the specification minimum', missing.length === 0, missing.join(' | '))
  check('9.2: realm, secret, certificate and key are present, and the secret is a placeholder, never a value', confLines.some((l) => l.startsWith('realm=')) && confLines.includes('static-auth-secret=__TURN_SECRET__') && confLines.some((l) => l.startsWith('cert=')) && confLines.some((l) => l.startsWith('pkey=')))
  const { BlockList, isIP } = await import('node:net')
  // coturn compares addresses family by family, so the two families are modelled as two lists
  // (Node's own BlockList would otherwise treat every IPv4 address as IPv4-mapped IPv6).
  const deny4 = new BlockList()
  const deny6 = new BlockList()
  let badRange = ''
  for (const l of confLines.filter((x) => x.startsWith('denied-peer-ip='))) {
    const [from, to] = l.slice('denied-peer-ip='.length).split('-') as [string, string | undefined]
    const fam = isIP(from) === 6 ? 'ipv6' : 'ipv4'
    const list = fam === 'ipv6' ? deny6 : deny4
    try {
      if (to) list.addRange(from, to, fam)
      else list.addAddress(from, fam)
    } catch {
      badRange = l
    }
  }
  check('9.2: every denied-peer-ip entry is a valid address or ascending range', badRange === '', badRange)
  const mustBlock = ['0.0.0.0', '127.0.0.1', '10.1.2.3', '172.16.5.5', '192.168.1.1', '169.254.169.254', '100.64.0.1', '198.18.0.1', '192.0.2.1', '255.255.255.255', '::', '::1', '::ffff:127.0.0.1', '::ffff:10.0.0.5', '::ffff:0.0.0.0', '64:ff9b::7f00:1', 'fe80::1', 'fc00::1', 'fd12:3456::1', '2001:db8::1', '2002:7f00:1::1']
  const denied = (a: string) => (isIP(a) === 6 ? deny6.check(a, 'ipv6') : deny4.check(a, 'ipv4'))
  const leaks = mustBlock.filter((a) => !denied(a))
  check('9.2: the deny list blocks loopback, private, link-local (cloud metadata), 0.0.0.0, IPv4-mapped and translated IPv6 forms', leaks.length === 0, leaks.join(' '))
  const mustAllow = ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111', '2a00:1450:4001:81a::200e']
  const overblocked = mustAllow.filter((a) => denied(a))
  check('9.2: ordinary public addresses are still reachable through the relay', overblocked.length === 0, overblocked.join(' '))
  const render = (secret: string, realm = 'turn.test') => sh('bash', ['infra/coturn/render.sh'], { env: { TURN_SECRET: secret, TURN_REALM: realm, PATH: process.env.PATH ?? '' } })
  const good = render('x'.repeat(48))
  check('9.2: the render script fills the secret and realm and leaves no placeholder behind', good.status === 0 && !/__TURN_/.test(good.stdout) && good.stdout.includes(`static-auth-secret=${'x'.repeat(48)}`) && good.stdout.includes('realm=turn.test'))
  check('9.2: the render script refuses a short secret, a bad realm and secrets with sed-special characters', [render('short').status, render('x'.repeat(48), 'bad realm;').status, render(`${'x'.repeat(40)}&`).status, render(`${'x'.repeat(40)}|`).status].every((c) => c !== 0))
  check('9.2: credentials follow the coturn REST format (timestamp:user, base64 HMAC-SHA1) with a 10 minute life', /createHmac\('sha1'/.test(strip(read1('apps/server/src/signaling/turn.ts'))) && conf.turnTtlSeconds === 600)
  // 9.3
  const caddyTxt = read1('infra/proxy/Caddyfile')
  const plainHttp = caddyTxt.split('\n').filter((l) => /^http:\/\//.test(l.trim()))
  check('9.3: TLS is terminated at the proxy with automatic certificates, port 80 only redirects, and the API shares the same certificate setup', plainHttp.length === 0 && /automatically/i.test(caddyTxt) && /reverse_proxy 127\.0\.0\.1:3001/.test(caddyTxt))
  // 10.1
  const { getChain } = await import('../src/onchain-facts.ts')
  const arc = getChain(5042002)
  check('10.1: the network values shown to users match the specification table', arc?.name === 'Arc Testnet' && arc.rpcUrls[0] === 'https://rpc.testnet.arc.io' && arc.nativeCurrency.symbol === 'USDC' && arc.explorerBase === 'https://explorer.testnet.arc.io' && /NetworkDetails/.test(strip(read1('src/components/WalletCard.tsx'))))
  check('10.1: nothing relies on chain-registry auto-detection (explicit switch and manual values)', /switchChain\(\{ chainId: CHAIN_ID \}\)/.test(strip(read1('src/components/WalletCard.tsx'))))
  // 10.2 / 10.3
  const onboarding = strip(read1('src/components/OnboardingCard.tsx'))
  check('10.2/10.3: the checklist has the six caller steps and four callee steps, with the faucet link', (onboarding.match(/<Step /g) ?? []).length === 10 && /faucet\.circle\.com/.test(onboarding))
  const profile = strip(read1('src/components/ProfileCard.tsx'))
  check('10.3: registering the settler explains what it permits and what the risk is', /stolen/.test(profile) && /closes? the session|close a session early/.test(profile) && /never send your money anywhere else/.test(profile))
  // 10.4
  check('10.4: only typed data is signed for payments; no plain message is signed anywhere (sign-in is done by Privy)', /signTypedData\(/.test(useCallSrc) && !/eth_sign|personal_sign|signMessage/.test(webAll))
  check('10.4: approvals use the exact budget, never an unlimited allowance', /args:\s*\[terms\.escrow, budget\]/.test(useCallSrc) && !/maxUint256|MaxUint256|2n \*\* 256n/.test(webAll))
  check('10.4: no raw 18-decimal native value is ever shown (no native balance hooks, no ether or unit helpers)', !/useBalance\(|formatEther|parseEther|formatUnits|parseUnits/.test(webAll))
  const facts = strip(read1('src/components/EscrowFacts.tsx'))
  check('10.4: every wallet prompt is accompanied by the escrow address, the chain and a source link', /#code/.test(facts) && /requireChain/.test(facts) && ['CallCard', 'ProfileCard', 'HistoryCard'].every((c) => /<EscrowFacts/.test(strip(read1(`src/components/${c}.tsx`)))))
  // 10.5
  check('10.5: the live meter shows elapsed time, amount owed or earned, and budget remaining', /clock\(state\.seconds\)/.test(callCard) && /Owed so far/.test(callCard) && /Budget left/.test(callCard) && /Earned so far/.test(callCard))
  check('10.5: connection state and "waiting for payment authorisation" are both indicated', /state\.connection/.test(callCard) && /awaitingSignature/.test(callCard) && /Waiting for payment authorisation/.test(callCard))
  check('10.5: a hang-up or cancel control is on screen in every phase of a call, and relay-only is a setting', !/phase !== 'preparing' && \(/.test(callCard) && /Cancel the call/.test(callCard) && /setRelayOnly/.test(callCard))
  // 11: stolen settler key can only claim and finalize
  const workerWrites = [...settleSrc.matchAll(/send\('(\w+)'/g)].map((m) => m[1] ?? '')
  check('11: the worker can only ever send claim and finalize (a stolen settler key gains no other action)', workerWrites.length > 0 && workerWrites.every((w) => w === 'claim' || w === 'finalize') && !/'reclaim'|'setSettler'|'openSession'/.test(settleSrc))

  // ------------------------------------------------------------ C5. defects found by the code review
  console.log('\n-- C5. code review fixes are in place')
  const ledgerSrc = strip(read1('apps/server/src/ledger/calls.ts'))
  const callsSig = strip(read1('apps/server/src/signaling/calls.ts'))
  const serverIdx = strip(read1('apps/server/src/index.ts'))
  const sigIdx = strip(read1('apps/server/src/signaling/index.ts'))
  const dbIdx = strip(read1('apps/server/src/db/index.ts'))
  const queueSrc = strip(read1('apps/server/src/ledger/queue.ts'))
  check('a state change and its log line are one statement (no call changes state without a record)', /with moved as/.test(ledgerSrc) && !/await logEvent\(id, event\?\.type/.test(ledgerSrc))
  check('the upgrade handler cannot crash the server: socket error listener and a catch-all that answers 400', /socket\.on\('error'/.test(serverIdx) && /catch \{\s*refuse\(socket, '400 Bad Request'\)/.test(serverIdx))
  check('ending a call cannot throw: every step is guarded and the payer lock is always released', /try \{[\s\S]*stopRow\(live\.id[\s\S]*\} catch \(error\)[\s\S]*\} finally \{[\s\S]*lock:payer/.test(callsSig) && /reapOrphans/.test(callsSig))
  check('a call that was ended while the database answered never rings, accepts or connects', (callsSig.match(/live\.ending/g) ?? []).length >= 6)
  check('a callee who has a call of their own is refused both when creating and when ringing', /callOf\.has\(payer\.address\)/.test(routesSrc) && /callOf\.has\(payee\.address\)/.test(routesSrc) && /callOf\.get\(live\.payee\)/.test(callsSig))
  check('the payer confirms the rate they were shown (409 rate-changed)', /rate-changed/.test(routesSrc) && /ratePerSecond: ratePerSecond\.toString\(\)/.test(useCallSrc))
  check('rate limits count real clients behind the proxy (trustProxy for loopback, X-Forwarded-For passed on)', /trustProxy:\s*'127\.0\.0\.1'/.test(routesSrc) && /xfwd:\s*true/.test(read1('vite.config.ts')))
  check('the rate limiter always leaves an expiry on its counter (one transaction)', /multi\(\)\.incr\(k\)\.expire\(k, windowSeconds, 'NX'\)/.test(dbIdx))
  check('sign-out closes the socket and the heartbeat closes sockets past their absolute session lifetime', /closeSocketFor/.test(routesSrc) && /sessionExpiresAt/.test(sigIdx))
  check('the Postgres pool logs idle-client errors instead of crashing', /pool\.on\('error'/.test(dbIdx))
  check('worker passes never overlap, the cursor only moves forward, and a settlement sweep exists', /let running = false/.test(workerSrc) && /greatest\(chain_cursor\.last_block/.test(indexerSrc) && /sweepUnsettled/.test(workerSrc))
  check('finished jobs are removed before a call is queued again (a fixed job id would otherwise swallow it)', /isCompleted\(\)/.test(queueSrc) && /isFailed\(\)/.test(queueSrc))
  check('a lock that lands after settlement is found and refunded (indexer reopens the call)', /lateLock/.test(indexerSrc) && /reopenForSettlement/.test(ledgerSrc))
  check('the web flow ignores stale attempts, never leaves a second microphone stream open, and guards a double Answer', /attemptRef/.test(useCallSrc) && /never leave an earlier stream running/.test(read1('src/hooks/useCall.ts')) && /acceptingRef/.test(useCallSrc))
  check('the edge config proxies /api and the WebSocket to the server on the app origin', /handle_path \/api\/\*/.test(caddyTxt))
  check('the expiry margin covers the lock timeout, so a slow wallet cannot push the lock past expiry', conf.expirySafetyMarginSeconds >= Math.ceil(conf.lockTimeoutMs / 1000))

  // ------------------------------------------------------------ D. database schema against 8.2
  check('a deployment block that is ahead of the chain head (wrong chain or stale setting) is ignored with a warning', /ESCROW_DEPLOY_BLOCK is ahead of the chain head/.test(read1('apps/worker/src/indexer.ts')))

// ------------------------------------------------------------ C6. Privy sign-in, usernames, wallets, installable app
  console.log('\n-- C6. Privy sign-in, usernames, wallets and the installable app')
  const authIdx = strip(read1('apps/server/src/auth/index.ts'))
  const routesC6 = strip(read1('apps/server/src/http/routes.ts'))
  const usersSrc = strip(read1('apps/server/src/ledger/users.ts'))
  check('the wallet-signature sign-in (SIWE and nonces) is gone from the server and from the web app', !/siwe|nonce/i.test(authIdx) && !/siwe/i.test(routesC6) && !/siwe|connectkit/i.test(webAll))
  check('sign-in routes: POST /auth/privy exists, /auth/nonce and /auth/verify do not', /app\.post\('\/auth\/privy'/.test(routesC6) && !/'\/auth\/(nonce|verify)'/.test(routesC6))
  check('the Privy app secret is server-only: not in any web file and never given a VITE_ prefix', !/PRIVY_APP_SECRET/.test(webAll) && files.filter((f) => /\.(ts|tsx|html)$/.test(f)).every((f) => !/VITE_PRIVY_APP_SECRET/.test(read1(f)) || /diagnostics-static/.test(f)))
  check('usernames: lowercase letters, digits and underscore only, reserved names blocked, chosen once', /\[a-z0-9_\]\{3,20\}/.test(usersSrc) && /RESERVED/.test(usersSrc) && /where id = \$1 and handle is null/.test(usersSrc))
  check('usernames are unique at the database (a unique column) so simultaneous claims cannot both win', /handle text unique/.test(read1('apps/server/src/ledger/schema.sql')))
  check('the wallet is linked once and cannot change (conditional update)', /address is null or address = \$2/.test(usersSrc))
  check('calling, the socket ticket and the live connection all require a wallet', /walletRequired/.test(routesC6) && (routesC6.match(/preHandler: walletRequired/g) ?? []).length >= 3 && /'wallet'/.test(strip(read1('apps/server/src/index.ts'))))
  check('username and wallet routes are rate limited per account', /username-claim/.test(routesC6) && /wallet-link/.test(routesC6) && /username-check/.test(routesC6))
  check('Privy and jose are pinned to exact versions', ['@privy-io/react-auth', '@privy-io/wagmi', 'jose'].every((k) => /^\d+\.\d+\.\d+$/.test(pkg.dependencies[k] ?? '')))
  const useCallS = strip(read1('src/hooks/useCall.ts'))
  const privyCfg = strip(read1('src/lib/privy.ts'))
  check('payments sign silently while transactions keep the Privy confirmation screen', /showWalletUIs:\s*false/.test(useCallS) && /showWalletUIs:\s*true/.test(privyCfg))
  check('sign-in is Google with an email code as the fallback (Google cannot load in a frame), and wallets are never created automatically', /loginMethods:\s*\['google',\s*'email'\]/.test(privyCfg) && /createOnLogin:\s*'off'/.test(privyCfg))
  const onb = strip(read1('src/components/OnboardingPage.tsx'))
  check('onboarding offers create, import, and a smart wallet marked "coming later"', /Create a new wallet/.test(onb) && /Import an existing wallet/.test(onb) && /coming later/.test(onb))
  check('an imported private key is handed to Privy only: it is never sent to our API', !/api[<(][^)]*(privateKey|key\b)/.test(onb) && /type="password"/.test(onb))
  check('the Content-Security-Policy allows Privy (frames and connections) and no script from elsewhere', /frame-src[^;]*https:\/\/auth\.privy\.io/.test(caddyTxt) && /connect-src[^;]*https:\/\/auth\.privy\.io/.test(caddyTxt) && /script-src 'self';/.test(caddyTxt))
  const manifest = JSON.parse(read1('public/manifest.webmanifest')) as { name?: string; start_url?: string; display?: string; icons?: { src: string; sizes: string }[] }
  check('installable app: manifest with name, start page, standalone display and 192 and 512 icons that exist', Boolean(manifest.name && manifest.start_url && manifest.display === 'standalone') && ['192x192', '512x512'].every((z) => manifest.icons?.some((i) => i.sizes === z && existsSync(`public${i.src}`))))
  check('installable app: the page links the manifest, and the service worker never touches API or call traffic', /rel="manifest"/.test(read1('index.html')) && existsSync('public/sw.js') && !/caches|cache\.|\/api\//.test(strip(read1('public/sw.js'))))
  check('the service worker is registered only in the production build (never serves stale files in development)', /import\.meta\.env\.PROD/.test(read1('src/main.tsx')))
  const envExample = read1('.env.example')
  check('.env.example lists the Privy names with no values, and is allowed through .gitignore', /^VITE_PRIVY_APP_ID=$/m.test(envExample) && /^PRIVY_APP_SECRET=$/m.test(envExample) && /^!\.env\.example$/m.test(read1('.gitignore')) && /^\.env$/m.test(read1('.gitignore')))

console.log('\n-- D. database schema against spec 8.2')
  const admin = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await admin.connect()
  await admin.query('drop database if exists calls_diag2 with (force)')
  await admin.query('create database calls_diag2')
  await admin.end()
  const u = new URL(process.env.DATABASE_URL!)
  u.pathname = '/calls_diag2'
  const scratch = new pg.Client({ connectionString: u.toString() })
  await scratch.connect()
  const ddl = read1('apps/server/src/ledger/schema.sql')
  await scratch.query(ddl)
  let idem = true
  try { await scratch.query(ddl) } catch { idem = false }
  check('schema applies cleanly and can be re-applied (idempotent)', idem)
  const cols = async (t: string) =>
    (await scratch.query<{ column_name: string; data_type: string; is_nullable: string; numeric_precision: number | null; numeric_scale: number | null }>(
      "select column_name, data_type, is_nullable, numeric_precision, numeric_scale from information_schema.columns where table_name = $1", [t])).rows
  const callCols = await cols('calls')
  const col = (n: string) => callCols.find((c) => c.column_name === n)
  const spec: Record<string, string[]> = {
    users: ['id', 'address', 'handle', 'rate_per_second', 'available', 'created_at'],
    calls: ['id', 'session_id', 'payer_id', 'payee_id', 'rate_per_second', 'budget', 'chain_expiry', 'state', 'end_reason', 'created_at', 'connected_at', 'ended_at', 'blocks_paid', 'highest_cumulative', 'highest_voucher_sig', 'lock_tx', 'claim_tx', 'finalize_tx'],
    call_events: ['id', 'call_id', 'at', 'type', 'data'],
    chain_cursor: ['name', 'last_block'],
  }
  for (const [t, names] of Object.entries(spec)) {
    const have = (await cols(t)).map((c) => c.column_name)
    check(`table ${t} has every column the spec lists`, names.every((n) => have.includes(n)), names.filter((n) => !have.includes(n)).join(','))
  }
  const money = ['budget', 'highest_cumulative', 'rate_per_second']
  check('all token amounts are numeric(78,0)', money.every((n) => col(n)?.numeric_precision === 78 && col(n)?.numeric_scale === 0))
  check('chain_expiry is bigint; voucher signature and session id are bytea', col('chain_expiry')?.data_type === 'bigint' && col('highest_voucher_sig')?.data_type === 'bytea' && col('session_id')?.data_type === 'bytea')
  check('users.address is empty until the wallet step, and the Privy id is unique', (await cols('users')).find((c) => c.column_name === 'address')?.is_nullable === 'YES' && (await scratch.query<{ indexdef: string }>("select indexdef from pg_indexes where tablename = 'users'")).rows.some((r) => /privy_did/.test(r.indexdef) && /UNIQUE/i.test(r.indexdef)))
  check('required columns are NOT NULL, optional ones nullable', col('state')?.is_nullable === 'NO' && col('payer_id')?.is_nullable === 'NO' && col('session_id')?.is_nullable === 'YES' && col('end_reason')?.is_nullable === 'YES')
  const idx = (await scratch.query<{ indexdef: string }>("select indexdef from pg_indexes where tablename = 'calls'")).rows.map((r) => r.indexdef)
  check('index on calls(payer_id, created_at desc)', idx.some((d) => /payer_id, created_at DESC/.test(d)))
  check('index on calls(payee_id, created_at desc)', idx.some((d) => /payee_id, created_at DESC/.test(d)))
  check('partial index on calls(state) excluding the terminal state', idx.some((d) => /\(state\)/.test(d) && /WHERE/.test(d)))
  check('address column must be lowercase (constraint enforced)', await scratch.query("insert into users (id, address) values (gen_random_uuid(), '0xABC')").then(() => false, () => true))
  const a = await scratch.query<{ id: string }>("insert into users (id, address) values (gen_random_uuid(), '0xaaa') returning id")
  const b = await scratch.query<{ id: string }>("insert into users (id, address) values (gen_random_uuid(), '0xbbb') returning id")
  const cid = (await scratch.query<{ id: string }>("insert into calls (id, payer_id, payee_id, rate_per_second, budget, chain_expiry, state, salt) values (gen_random_uuid(), $1, $2, 1, 100, 1, 'CREATED', '\\x00') returning id", [a.rows[0].id, b.rows[0].id])).rows[0].id
  const hi = await scratch.query("update calls set highest_cumulative = $2, highest_voucher_sig = '\\x01', blocks_paid = 2 where id = $1 and highest_cumulative < $2", [cid, '50'])
  const lo = await scratch.query("update calls set highest_cumulative = $2, highest_voucher_sig = '\\x02', blocks_paid = 1 where id = $1 and highest_cumulative < $2", [cid, '40'])
  check('voucher write statement from the spec only ever raises the stored highest (R9)', hi.rowCount === 1 && lo.rowCount === 0)
  check('database refuses a stored voucher above the budget', await scratch.query("update calls set highest_cumulative = 101 where id = $1", [cid]).then(() => false, () => true))
  const huge = '115792089237316195423570985008687907853269984665640564039457584007913129639935'
  check('a full uint256 amount fits and round-trips exactly', await scratch.query<{ v: string }>("select ($1::numeric(78,0))::text as v", [huge]).then((r) => r.rows[0].v === huge, () => false))

  // 8.9: one conditional write per voucher. Measured here on this machine, against a real database.
  const loadPool = new pg.Pool({ connectionString: u.toString(), max: 20 })
  const seed = await loadPool.query<{ id: string }>("insert into calls (id, payer_id, payee_id, rate_per_second, budget, chain_expiry, state, salt) select gen_random_uuid(), $1, $2, 1, 1000000000, 1, 'ACTIVE', '\\x00' from generate_series(1, 200) returning id", [a.rows[0].id, b.rows[0].id])
  const ids = seed.rows.map((r) => r.id)
  const latencies: number[] = []
  const t0 = performance.now()
  await Promise.all(
    Array.from({ length: 20 }, async (_, lane) => {
      const mine = ids.filter((_, i) => i % 20 === lane)
      for (let round = 1; round <= 150; round++) {
        const id = mine[round % mine.length]
        const started = performance.now()
        await loadPool.query('update calls set highest_cumulative = $2, highest_voucher_sig = $3, blocks_paid = $4 where id = $1 and highest_cumulative < $2', [id, String(round * 1000), '\\x01', round])
        latencies.push(performance.now() - started)
      }
    }),
  )
  const secs = (performance.now() - t0) / 1000
  latencies.sort((x, y) => x - y)
  const rate = latencies.length / secs
  console.log(`   (measured: ${latencies.length} voucher writes in ${secs.toFixed(2)} s = ${rate.toFixed(0)} writes/s on 20 connections; p95 ${latencies[Math.floor(latencies.length * 0.95)].toFixed(1)} ms. The spec's example is 200 writes/s for 1,000 calls at 5 s blocks.)`)
  check('8.9: the database sustains the spec example of 200 voucher writes per second (measured, local, 20 connections)', rate >= 200, `${rate.toFixed(0)}/s`)
  await loadPool.end()

  // 13.2: every allowed transition works and every other one is rejected, each leaving exactly one log line.
  const prevUrl = process.env.DATABASE_URL
  process.env.DATABASE_URL = u.toString()
  const ledger = await import('../apps/server/src/ledger/calls.ts')
  const dbModule = await import('../apps/server/src/db/index.ts')
  dbModule.db() // the pool is created now, against the scratch database
  process.env.DATABASE_URL = prevUrl
  const allStates = Object.keys(ledger.ALLOWED_TRANSITIONS) as (keyof typeof ledger.ALLOWED_TRANSITIONS)[]
  const wrongMoves: string[] = []
  let moves = 0
  for (const from of allStates) {
    for (const to of allStates) {
      const row = await scratch.query<{ id: string }>("insert into calls (id, payer_id, payee_id, rate_per_second, budget, chain_expiry, state, salt) values (gen_random_uuid(), $1, $2, 1, 100, 1, $3, decode(repeat('22', 32), 'hex')) returning id", [a.rows[0].id, b.rows[0].id, from])
      const id = row.rows[0].id
      const moved = await ledger.transition(id, [from], to)
      const logged = Number((await scratch.query<{ n: string }>('select count(*) as n from call_events where call_id = $1', [id])).rows[0].n)
      const stateNow = (await scratch.query<{ state: string }>('select state from calls where id = $1', [id])).rows[0].state
      const allowed = ledger.ALLOWED_TRANSITIONS[from].includes(to)
      moves++
      if (moved !== allowed || logged !== (allowed ? 1 : 0) || stateNow !== (allowed ? to : from)) wrongMoves.push(`${from}->${to}`)
    }
  }
  check(`13.2: all ${moves} state moves behave: the allowed ones apply and are logged once, every other move is rejected and changes nothing`, wrongMoves.length === 0, wrongMoves.slice(0, 6).join(' '))
  const TT = ledger.ALLOWED_TRANSITIONS
  check(
    '13.2/8.5: the table contains every transition the specification draws, and nothing leaves SETTLED',
    TT.CREATED.includes('AWAITING_LOCK') && TT.AWAITING_LOCK.includes('RINGING') && TT.AWAITING_LOCK.includes('FAILED') &&
      ['CONNECTING', 'DECLINED', 'MISSED', 'CANCELLED'].every((x) => TT.RINGING.includes(x as 'DECLINED')) &&
      TT.CONNECTING.includes('ACTIVE') && TT.CONNECTING.includes('FAILED') && TT.ACTIVE.includes('ENDING') &&
      ['ENDING', 'DECLINED', 'MISSED', 'CANCELLED', 'FAILED', 'EXPIRED'].every((x) => TT[x as 'ENDING'].includes('SETTLING')) &&
      TT.SETTLING.includes('SETTLED') && TT.SETTLED.length === 0,
  )
  const twoStep = await (async () => {
    const row = await scratch.query<{ id: string }>("insert into calls (id, payer_id, payee_id, rate_per_second, budget, chain_expiry, state, salt) values (gen_random_uuid(), $1, $2, 1, 100, 1, 'ACTIVE', decode(repeat('33', 32), 'hex')) returning id", [a.rows[0].id, b.rows[0].id])
    const id = row.rows[0].id
    return !(await ledger.transition(id, ['ACTIVE'], 'SETTLED')) && !(await ledger.transition(id, ['ACTIVE'], 'SETTLING'))
  })()
  check('13.2: a live call cannot skip straight to SETTLING or SETTLED', twoStep)
  await dbModule.closeAll()
  await scratch.end()

  // ------------------------------------------------------------ E. live dev stack via the preview path
  console.log('\n-- E. live dev stack through the preview proxy (port 5173)')
  const P = 'http://127.0.0.1:5173'
  const health = await fetch(`${P}/api/healthz`).catch(() => null)
  check('API reachable through the dev proxy', health?.status === 200)
  const who = privateKeyToAccount(generatePrivateKey())
  const ORIGIN = 'http://localhost:5173'
  // Signing in needs a real Google account, so this plants a session for a throwaway user in the dev
  // database and Redis, exactly as the server would, and removes it again at the end of this section.
  const devDb = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await devDb.connect()
  const fixtureUser = randomUUID()
  await devDb.query('insert into users (id, address, privy_did) values ($1, $2, $3)', [fixtureUser, who.address.toLowerCase(), `did:privy:diagstatic${fixtureUser.slice(0, 8)}`])
  const fixtureSid = randomBytes(32).toString('hex')
  const devRedis = new Redis(process.env.REDIS_URL!)
  await devRedis.set(`sess:${createHash('sha256').update(fixtureSid).digest('hex')}`, JSON.stringify({ userId: fixtureUser, address: who.address.toLowerCase(), createdAt: Date.now() }), 'EX', 600)
  const cookie = `__Host-sid=${fixtureSid}`
  check('a session cookie works through the proxy', (await fetch(`${P}/api/me`, { headers: { cookie } })).status === 200)
  const badToken = await fetch(`${P}/api/auth/privy`, { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN }, body: JSON.stringify({ accessToken: 'aaaaaaaaaaaa.bbbbbbbbbbbb.cccccccccccc' }) })
  check('the sign-in endpoint is reachable through the proxy and refuses a bad token (401, or 503 without Privy keys)', badToken.status === 401 || badToken.status === 503)
  const meRes = (await (await fetch(`${P}/api/me`, { headers: { cookie } })).json()) as { platform: { chainId: number; settler: string | null; escrow: string | null; blockSeconds: number } }
  const cfg = meRes.platform
  check('GET /me exposes Arc Testnet chain id, settler address and 5 second blocks', cfg.chainId === 5042002 && /^0x[0-9a-fA-F]{40}$/.test(cfg.settler ?? '') && cfg.blockSeconds === 5)
  console.log(`   (escrow configured on dev stack: ${cfg.escrow ? 'yes' : 'no, not deployed yet'})`)
  const wsReady = await new Promise<boolean>((resolve) => {
    const ws = new WebSocket('ws://127.0.0.1:5173/api/ws', { headers: { cookie, origin: ORIGIN } })
    const t = setTimeout(() => {
      ws.terminate()
      resolve(false)
    }, 5000)
    ws.on('open', () => {
      clearTimeout(t)
      ws.close()
      resolve(true)
    })
    ws.on('error', () => resolve(false))
  })
  check('authenticated WebSocket opens through the proxy', wsReady)
  const noCookie = await new Promise<boolean>((resolve) => {
    const ws = new WebSocket('ws://127.0.0.1:5173/api/ws', { headers: { origin: ORIGIN } })
    ws.on('open', () => (ws.terminate(), resolve(false)))
    ws.on('error', () => resolve(true))
    ws.on('unexpected-response', () => resolve(true))
  })
  check('WebSocket without a session cannot connect through the proxy', noCookie)
  await devRedis.del(`sess:${createHash('sha256').update(fixtureSid).digest('hex')}`)
  await devDb.query('delete from users where id = $1', [fixtureUser])
  await devDb.end()
  devRedis.disconnect()

  const dm = await fetch('http://127.0.0.1:9101/metrics').then((r) => r.text()).catch(() => '')
  const wm = await fetch('http://127.0.0.1:9102/metrics').then((r) => r.text()).catch(() => '')
  check('metrics are served on loopback ports for the server and the worker', dm.includes('# TYPE') && wm.includes('settle_queue_waiting'))
  check('metrics are not reachable through the public proxy path', (await fetch(`${P}/api/metrics`)).status === 404)
  const srcFiles = walk('src').filter((f) => /\.(tsx?|css)$/.test(f))
  const failed: string[] = []
  for (const f of srcFiles) {
    const r = await fetch(`${P}/${f}`).catch(() => null)
    if (!r || r.status !== 200) failed.push(`${f}:${r?.status}`)
  }
  check(`every web source file compiles in the dev server (${srcFiles.length} files)`, failed.length === 0, failed.join(','))
  const html = await fetch(P).then((r) => r.text())
  check('page shell serves the app entry', html.includes('/src/main.tsx'))
  // Errors logged while Vite hot-swaps a component that gained hooks are an HMR artifact (the page
  // needs one refresh); real defects keep logging after the last hot update, so only those count.
  type Line = { level: string; timestamp: number; message: string }
  const lines = existsSync('console.jsonl')
    ? read1('console.jsonl').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Line)
    : []
  const lastHot = Math.max(0, ...lines.filter((l) => l.message.includes('[vite] hot updated')).map((l) => l.timestamp))
  const since = Date.now() - 30 * 60_000
  const afterHot = lines.filter((l) => l.level === 'error' && l.timestamp > Math.max(since, lastHot + 2000))
  // A tab that loaded Privy's lazily loaded pieces while Vite was re-bundling dependencies logs
  // "Failed to fetch dynamically imported module". If every such file is served fine now, the fault is the
  // stale tab (one refresh clears it), not the app.
  const staleUrls = afterHot.flatMap((l) => (/Failed to fetch dynamically imported module: (\S+)/.exec(l.message)?.[1] ? [/Failed to fetch dynamically imported module: (\S+)/.exec(l.message)![1]] : []))
  const staleOk: string[] = []
  for (const u of new Set(staleUrls)) {
    const local = u.replace(/^https:\/\/[^/]+/, P)
    if ((await fetch(local).catch(() => null))?.status === 200) staleOk.push(u)
  }
  const realErrs = afterHot.filter((l) => !(/Failed to fetch dynamically imported module: (\S+)/.exec(l.message)?.[1] && staleOk.includes(/Failed to fetch dynamically imported module: (\S+)/.exec(l.message)![1])))
  if (afterHot.length > realErrs.length) console.log(`   (${afterHot.length - realErrs.length} console error(s) are a stale preview tab that loaded files while Vite was re-bundling; they are served fine now. Hard refresh the preview once.)`)
  const hmrErrs = lines.filter((l) => l.level === 'error' && l.timestamp > since && l.timestamp <= lastHot + 2000)
  if (hmrErrs.length) console.log(`   (${hmrErrs.length} console error(s) coincide with hot reloads; refresh the preview once to clear them)`)
  check('no browser console errors after the last hot update', realErrs.length === 0, realErrs.map((e) => e.message.slice(0, 80)).join(' | '))

  // ------------------------------------------------------------ F. services and dependency audit
  console.log('\n-- F. services and dependencies')
  const ps = sh('docker', ['ps', '--format', '{{.Names}} {{.Status}}'])
  check('Postgres and Redis containers are healthy', /postgres.*healthy/.test(ps.stdout) && /redis.*healthy/.test(ps.stdout), ps.stdout)

  const dump = '/tmp/calls-backup.dump'
  const bk = sh('bash', ['infra/backup.sh', 'backup', dump])
  check('8.11: a backup is written', bk.status === 0 && existsSync(dump) && statSync(dump).size > 1000, bk.stderr.slice(0, 200))
  sh('docker', ['exec', 'infra-postgres-1', 'psql', '-U', 'calls', '-d', 'postgres', '-c', 'drop database if exists calls_restore_test with (force)'])
  const rs = sh('bash', ['infra/backup.sh', 'restore', dump, 'calls_restore_test'])
  const ru = new URL(process.env.DATABASE_URL!)
  ru.pathname = '/calls_restore_test'
  const src = new pg.Pool({ connectionString: process.env.DATABASE_URL })
  const dst = new pg.Pool({ connectionString: ru.toString() })
  const counts = async (p: pg.Pool) => {
    const out: Record<string, string> = {}
    for (const t of ['users', 'calls', 'call_events', 'chain_cursor']) out[t] = (await p.query<{ n: string }>(`select count(*) as n from ${t}`)).rows[0].n
    return out
  }
  const cs = await counts(src)
  const cd = await counts(dst)
  check('8.11: the restore is tested: every table comes back with the same row count', rs.status === 0 && JSON.stringify(cs) === JSON.stringify(cd), `${JSON.stringify(cs)} vs ${JSON.stringify(cd)}`)
  await src.end()
  await dst.end()
  sh('docker', ['exec', 'infra-postgres-1', 'psql', '-U', 'calls', '-d', 'postgres', '-c', 'drop database if exists calls_restore_test with (force)'])
  const dev = new pg.Pool({ connectionString: process.env.DATABASE_URL })
  const tables = await dev.query<{ table_name: string }>("select table_name from information_schema.tables where table_schema = 'public'")
  check('dev database has the ledger tables (server migrated on boot)', ['users', 'calls', 'call_events', 'chain_cursor'].every((t) => tables.rows.some((r) => r.table_name === t)))
  await dev.end()
  const r = new Redis(process.env.REDIS_URL!)
  const anon = new Redis('redis://127.0.0.1:6379', { lazyConnect: true, maxRetriesPerRequest: 0 })
  anon.on('error', () => undefined)
  const anonOk = await anon.ping().then(() => true, () => false)
  anon.disconnect()
  check('Redis answers and requires a password', (await r.ping()) === 'PONG' && !anonOk)
  check('Redis keys all carry the documented prefixes', (await r.keys('*')).every((k) => /^(nonce|sess|wsticket|call|lock:payer|rl|bull|alertlock):/.test(k)))
  r.disconnect()
  const audit = sh('bun', ['audit', '--json'], { timeout: 90_000 })
  let advisories: Record<string, { severity: string }[]> = {}
  try { advisories = JSON.parse(audit.stdout) as typeof advisories } catch { /* offline */ }
  const names = Object.keys(advisories)
  const runtimeRoots = ['fastify', 'pg', 'ioredis', 'bullmq', 'ws', 'viem']
  const reachable = names.filter((n) => {
    if (n === 'zod') return false // handled below: only nested 3.x copies are flagged
    const why = sh('bun', ['why', n]).stdout
    return runtimeRoots.some((root) => new RegExp(`[├└]─ ${root}@`).test(why) || why.includes(`${root}@`) && !/@circle-fin|@walletconnect|firebase|@metamask|@solana|@coral|@ethersproject|wagmi|connectkit|@web3icons/.test(why))
  })
  const ourZod = JSON.parse(read1('node_modules/zod/package.json')) as { version: string }
  console.log(`   (audit: ${names.length} flagged packages: ${names.join(', ')})`)
  check('dependency audit ran', names.length > 0 || audit.status === 0)
  check('no flagged package is reachable from the server or worker runtime', reachable.length === 0, reachable.join(','))
  check('the zod copy the server uses is past the fixed version (4.6.6)', ourZod.version.split('.').map(Number).join('.') >= '4.6.6' && Number(ourZod.version.split('.')[0]) === 4)
} catch (e) {
  console.error('\nDIAGNOSTIC ABORTED:', e instanceof Error ? e.stack : e)
  check('diagnostic ran to completion', false, e instanceof Error ? e.message : String(e))
} finally {
  teardown()
}

const { failures, total } = summary()
console.log(failures === 0 ? `\nall ${total} checks passed` : `\n${failures} of ${total} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
