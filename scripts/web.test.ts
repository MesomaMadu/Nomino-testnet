import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { CALL } from '../packages/shared/src/config/call.ts'

test('wallet connector dependencies decode links and preserve optional wallet request fields', async () => {
  const root = createRequire(import.meta.url)
  const connectors = createRequire(root.resolve('@wagmi/connectors'))
  const provider = createRequire(connectors.resolve('@walletconnect/ethereum-provider'))
  const nested = createRequire(provider.resolve('@reown/appkit'))
  assert.equal(root('query-string').parse('name=Test%20Caller').name, 'Test Caller')
  for (const scope of [root, nested]) {
    const entry = scope.resolve('@reown/appkit-wallet')
    const schemas = await import(pathToFileURL(resolve(dirname(entry), '../src/W3mFrameSchema.js')).href)
    assert.equal(schemas.AppConnectEmailRequest.safeParse({ email: 'tester@example.com' }).success, true)
    assert.equal(schemas.WalletGetAssetsRequest.safeParse({ method: 'wallet_getAssets' }).success, true)
    assert.equal(schemas.WalletRevokePermissionsRequest.safeParse({ method: 'wallet_revokePermissions' }).success, true)
    assert.equal(schemas.AppConnectEmailRequest.safeParse({ email: false }).success, false)
  }
})
import {
  checkCharacter,
  dialTarget,
  formatId,
  generateId,
  normalizeId,
  rateFromMinute,
  usdc,
} from '../packages/shared/src/nomino-id.ts'
import { transition } from '../apps/server/src/web/lifecycle.ts'

test('generated IDs are numeric and round-trip without tying identity to a handle or wallet', () => {
  const ids = new Set(Array.from({ length: 1000 }, generateId))
  assert.equal(ids.size, 1000)
  for (const id of ids) {
    assert.equal(id.length, CALL.NOMINO_ID_RANDOM_CHARS + 1)
    assert.match(id, /^\d{12}$/)
    assert.equal(normalizeId(formatId(id)), id)
  }
  const body = '01010101010'
  const id = body + checkCharacter(body)
  assert.equal(normalizeId(formatId(id).replace(/-/g, ' ')), id)
  assert.equal(dialTarget('@AlEX_2'), '@alex_2')
})
test('every single-digit substitution is rejected before dialing', () => {
  const id = generateId()
  for (let i = 0; i < id.length; i++)
    for (const c of CALL.ID_ALPHABET)
      if (id[i] !== c) {
        assert.equal(dialTarget(id.slice(0, i) + c + id.slice(i + 1)), null)
      }
})
test('every adjacent digit transposition is detected before dialing', () => {
  for (let pos = 0; pos < CALL.NOMINO_ID_RANDOM_CHARS - 1; pos++) {
    let missed = 0
    for (const c of CALL.ID_ALPHABET.slice(1)) {
      const chars = Array<string>(CALL.NOMINO_ID_RANDOM_CHARS).fill('0')
      chars[pos] = c
      const checksum = checkCharacter(chars.join(''))
      chars[pos] = '0'
      chars[pos + 1] = c
      if (normalizeId(chars.join('') + checksum)) missed++
    }
    assert.equal(missed, 0)
  }
})
test('rate entry rounds to nearest whole unit per second and preserves dust', () => {
  assert.equal(rateFromMinute('0.1'), 1667n)
  assert.equal(usdc(1667n * 60n), '0.10002')
  assert.equal(rateFromMinute('0.00006'), CALL.DEFAULT_RATE_PER_SECOND)
  assert.equal(usdc(CALL.DEFAULT_RATE_PER_SECOND * BigInt(CALL.TICK_MS / 1000)), '0.000003')
  for (const bad of ['0', '-1', '1e3', '1.0000001', '999999999', '']) assert.equal(rateFromMinute(bad), null)
})
test('only a callee delivery acknowledgment can change Calling to Ringing', () => {
  assert.deepEqual(transition('calling', 'callee', 'delivered'), { state: 'ringing' })
  assert.equal(transition('calling', 'caller', 'delivered'), null)
  assert.equal(transition('calling', 'server', 'delivered'), null)
})
test('first cancel, answer or timeout wins and terminal events cannot reopen calls', () => {
  for (const state of ['calling', 'ringing'] as const) {
    assert.deepEqual(transition(state, 'caller', 'cancel'), { state: 'ended', reason: 'cancelled' })
    assert.deepEqual(transition(state, 'server', 'timeout'), { state: 'ended', reason: 'no_answer' })
    assert.deepEqual(transition(state, 'callee', 'answer'), { state: 'connecting' })
  }
  assert.equal(transition('ended', 'callee', 'answer'), null)
  assert.equal(transition('connecting', 'caller', 'cancel'), null)
})
test('audio activation belongs to the server and liveness reports are state and role bound', () => {
  assert.equal(transition('connecting', 'callee', 'verified'), null)
  assert.deepEqual(transition('connecting', 'server', 'verified'), { state: 'active' })
  assert.deepEqual(transition('connecting', 'server', 'lock_timeout'), {
    state: 'ended',
    reason: 'failed_lock',
  })
  for (const state of ['calling', 'ringing', 'connecting', 'ended'] as const)
    assert.equal(transition(state, 'callee', 'missed_vouchers'), null)
  assert.equal(transition('active', 'caller', 'missed_vouchers'), null)
  assert.deepEqual(transition('active', 'callee', 'missed_vouchers'), {
    state: 'ended',
    reason: 'missed_vouchers',
  })
})

test('media tolerates mute, adapts to loss and backs off ICE restart', async () => {
  const { assess, Recovery } = await import('../packages/shared/src/media-health.ts')
  const normal = { at: 0, connected: true, interrupted: false, received: 40, sent: 30, playback: 1, lost: 0 }
  assert.equal(assess(normal, { ...normal, at: 4000 }).status, 'healthy')
  assert.equal(assess(normal, { ...normal, received: 50, playback: 2, lost: 2 }).bitrate, 12000)
  assert.equal(assess(normal, { ...normal, received: 41 }).status, 'interrupted')
  assert.equal(assess(normal, { ...normal, sent: 55, rttMs: 900 }).status, 'reconnecting')
  const r = new Recovery()
  assert.equal(r.update('reconnecting', 0), 'wait')
  assert.equal(r.update('reconnecting', 2000), 'wait')
  assert.equal(r.update('reconnecting', 6000), 'restart')
  assert.equal(r.update('reconnecting', 7000), 'wait')
  assert.equal(r.update('healthy', 15000), 'continue')
  assert.equal(r.update('interrupted', 16000), 'wait')
  assert.equal(r.update('interrupted', 16000 + CALL.RECOVERY_MS), 'end')
})

test('both public transports exclude legacy payment and call routes', async () => {
  const { allowedPath } = await import('../apps/server/src/web/allowed.ts')
  for (const path of ['/calls', '/calls/id/voucher','/settle','/me']) assert.equal(allowedPath(path), false)
  for (const path of ['/web/signal/poll','/auth/native-refresh','/me/wallet']) assert.equal(allowedPath(path), true)
})

test('offline payment model counts each funded healthy interval once and never exceeds budget', async () => {
  const {project,simulate} = await import(pathToFileURL(resolve('scripts/payment-load.mjs')).href)
  assert.equal(project(1800,1000).gatewaySettles, 600000)
  assert.equal(project(1800,1000).escrowFinalSettles, 1000)
  const first={id:1,durationMs:3000,healthy:true,acknowledged:true,funded:true}
  const ticks=[first,first,{...first,id:2,healthy:false},{...first,id:3,acknowledged:false},
    {...first,id:4,funded:false},{...first,id:5},{...first,id:6}]
  for(const rail of ['escrow','gateway']) {
    assert.deepEqual(simulate(rail,7n,1n,ticks), {paid:6n,unused:1n})
    assert.deepEqual(simulate(rail,100n,2n,ticks), {paid:18n,unused:82n})
  }
})
