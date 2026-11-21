import type { Address, Hex } from 'viem'
import { deriveSessionId, voucherTypedData } from '../../packages/shared/src/voucher.ts'
import { Client, USDC, escrow, escrowAbi, fund, mockAbi, pub, sleep, waitFor } from './harness.ts'

export interface Terms {
  callId: string
  escrow: Address
  salt: Hex
  payee: Address
  budget: string
  expiry: number
  ratePerSecond: string
  blockSeconds: number
}

let failures = 0
const results: { ok: boolean; name: string }[] = []
export function check(name: string, ok: boolean, detail = '') {
  results.push({ ok, name })
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `  (${detail})` : ''}`)
}
export const summary = () => ({ failures, total: results.length })

export const units = (usdc: number) => BigInt(Math.round(usdc * 1_000_000))

export async function mine(hash: Hex) {
  return pub.waitForTransactionReceipt({ hash })
}

/** A callee ready to take calls: profile saved, settler registered on chain, available. */
export async function makeCallee(handle: string, rate: bigint): Promise<Client> {
  const c = new Client()
  await fund(c.address, 0n)
  await c.login()
  await c.connect()
  const named = await c.api('PUT', '/me/username', { username: handle })
  if (named.status !== 200) throw new Error(`username claim failed: ${named.status}`)
  const saved = await c.api('PUT', '/me/profile', { ratePerSecond: rate.toString() })
  if (saved.status !== 200) throw new Error(`profile save failed: ${saved.status}`)
  const settlerAddr = (await c.api<{ platform: { settler: string } }>('GET', '/me')).body.platform.settler
  await mine(await c.wallet.writeContract({ address: escrow, abi: escrowAbi, functionName: 'setSettler', args: [settlerAddr as Address] }))
  const on = await c.api('PUT', '/me/profile', { available: true })
  if (on.status !== 200) throw new Error(`availability failed: ${on.status}`)
  return c
}

export async function makePayer(usdc: number): Promise<Client> {
  const c = new Client()
  await fund(c.address, units(usdc))
  await c.login()
  await c.connect()
  return c
}

export async function approveExact(c: Client, amount: bigint) {
  await mine(await c.wallet.writeContract({ address: USDC, abi: mockAbi, functionName: 'approve', args: [escrow, amount] }))
}

export async function openOnChain(c: Client, t: Terms, overrides: { budget?: bigint; payee?: Address } = {}) {
  const budget = overrides.budget ?? BigInt(t.budget)
  await approveExact(c, budget)
  return c.wallet.writeContract({
    address: escrow,
    abi: escrowAbi,
    functionName: 'openSession',
    args: [t.salt, overrides.payee ?? t.payee, budget, BigInt(t.expiry)],
  })
}

/** Spec steps 2-3: create the call, lock exactly the agreed budget, report the transaction. */
export async function placeCall(payer: Client, handle: string, budget: bigint) {
  const created = await payer.api<Terms>('POST', '/calls', { payee: handle, budget: budget.toString() })
  if (created.status !== 200) throw new Error(`create call failed: ${created.status} ${JSON.stringify(created.body)}`)
  const terms = created.body
  const hash = await openOnChain(payer, terms)
  await mine(hash)
  const lock = await payer.api('POST', `/calls/${terms.callId}/lock`, { txHash: hash })
  if (lock.status !== 200) throw new Error(`lock report failed: ${lock.status}`)
  return { terms, hash }
}

export async function signVoucher(c: Client, t: Terms, cumulative: bigint): Promise<Hex> {
  const sessionId = deriveSessionId(c.address, t.salt)
  return c.account.signTypedData(voucherTypedData(t.escrow, sessionId, cumulative))
}

export const sessionIdOf = (c: Client, t: Terms) => deriveSessionId(c.address, t.salt)

/** Ring, accept, connect media on both sides. Resolves once the server says the call is active. */
export async function answerAndConnect(payer: Client, callee: Client, callId: string) {
  const incoming = await callee.next('incoming', 8000, { callId })
  callee.send({ t: 'call.accept', callId })
  await Promise.all([payer.next('accepted'), callee.next('accepted')])
  payer.send({ t: 'media.connected', callId })
  callee.send({ t: 'media.connected', callId })
  await payer.next('active')
  return incoming
}

/** Answer the next `n` voucher requests correctly. Returns the amounts paid. */
export async function payBlocks(payer: Client, t: Terms, n: number): Promise<bigint[]> {
  const paid: bigint[] = []
  for (let i = 1; i <= n; i++) {
    const req = await payer.next('voucher_request', 6000)
    const amount = BigInt(String(req.due))
    payer.send({
      t: 'voucher',
      callId: t.callId,
      seq: req.seq,
      cumulative: req.due,
      sig: await signVoucher(payer, t, amount),
    })
    await payer.next('voucher_ok', 6000)
    paid.push(amount)
  }
  return paid
}

export async function waitSettled(c: Client, callId: string, ms = 60000) {
  return waitFor(
    async () => {
      const r = await c.api<{ state: string; claimTx: string | null; finalizeTx: string | null; endReason: string | null; amount: string }>('GET', `/calls/${callId}`)
      return r.body.state === 'SETTLED' ? r.body : null
    },
    ms,
    `call ${callId} to settle`,
  )
}

export { sleep }
