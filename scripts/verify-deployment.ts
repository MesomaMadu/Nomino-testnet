// Compares the deployed escrow with the shared TypeScript definitions (constants, voucher digest, chain).
import { createPublicClient, hashTypedData, http, keccak256, toHex } from 'viem'
import { arcTestnet } from 'viem/chains'
import { callEscrowAbi } from '../src/abi/callEscrow.ts'
import { GRACE_SECONDS, MAX_BUDGET, MAX_DURATION_SECONDS, MIN_BUDGET, voucherTypedData } from '../packages/shared/src/voucher.ts'

const address = process.env.VITE_CALL_ESCROW_ADDRESS as `0x${string}`
if (!address) throw new Error('VITE_CALL_ESCROW_ADDRESS is not set')
const client = createPublicClient({ chain: arcTestnet, transport: http(arcTestnet.rpcUrls.default.http[0]) })
const read = (functionName: string, args: unknown[] = []) =>
  client.readContract({ address, abi: callEscrowAbi, functionName: functionName as never, args: args })

let failed = 0
const check = (name: string, ok: boolean, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` (${extra})` : ''}`); if (!ok) failed++ }

check('chain id is Arc Testnet', (await client.getChainId()) === 5042002)
check('MIN_BUDGET matches', (await read('MIN_BUDGET')) === MIN_BUDGET)
check('MAX_BUDGET matches', (await read('MAX_BUDGET')) === MAX_BUDGET)
check('GRACE matches', Number(await read('GRACE')) === GRACE_SECONDS)
check('MAX_DURATION matches', Number(await read('MAX_DURATION')) === MAX_DURATION_SECONDS)
check('USDC is the Arc USDC interface', String(await read('USDC')).toLowerCase() === '0x3600000000000000000000000000000000000000')
check('voucher typehash matches', (await read('VOUCHER_TYPEHASH')) === keccak256(toHex('Voucher(bytes32 sessionId,uint256 cumulativeAmount)')))
const sid = ('0x' + 'ab'.repeat(32)) as `0x${string}`
const onchain = await read('voucherDigest', [sid, 12345n])
check('voucher digest equals the viem typed-data hash for this contract and chain', onchain === hashTypedData(voucherTypedData(address, sid, 12345n)))
const code = (await client.getCode({ address })) ?? '0x'
check('contract code is present on chain', code.length > 2, `${(code.length - 2) / 2} bytes`)
const zero = await client.readContract({ address, abi: callEscrowAbi, functionName: 'sessions', args: [sid] })
check('a fresh session id is empty', (zero as readonly unknown[])[0] === '0x0000000000000000000000000000000000000000')
console.log(failed ? `\n${failed} check(s) failed` : '\nthe deployed contract matches the specification')
process.exit(failed ? 1 : 0)
