// Read-only preflight. Run with Node 24. A successful result never enables billing.
import { pathToFileURL } from 'node:url'

const facilitator = 'https://gateway-api-testnet.circle.com/v1/x402'

export async function probe(origin, network, request = fetch) {
  const url = new URL(origin)
  if (url.origin !== origin || !['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Specify the web app origin, without a path or trailing slash.')
  }
  const timeout = () => AbortSignal.timeout(10_000)
  const discovery = await request(facilitator + '/supported', {
    headers: { Origin: origin }, signal: timeout(), redirect: 'error',
  })
  if (!discovery.ok) throw new Error('Gateway discovery returned HTTP ' + discovery.status)
  const { kinds } = await discovery.json()
  const arc = kinds.find(kind => kind.network === network && kind.x402Version === 2 &&
    kind.scheme === 'exact' && kind.extra?.name === 'GatewayWalletBatched')
  const preflight = await request(facilitator + '/settle', {
    method: 'OPTIONS', redirect: 'error', signal: timeout(),
    headers: { Origin: origin, 'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type' },
  })
  const allowed = header => (preflight.headers.get(header) ?? '').toLowerCase()
    .split(',').map(token => token.trim())
  const origins = preflight.headers.get('access-control-allow-origin')
  const methods = allowed('access-control-allow-methods')
  const headers = allowed('access-control-allow-headers')
  return {
    arcBatchedPaymentsAdvertised: Boolean(arc),
    settlePreflightStatus: preflight.status,
    settlePreflightAllowsOrigin: preflight.ok && (origins === '*' || origins === origin) &&
      (methods.includes('*') || methods.includes('post')) &&
      (headers.includes('*') || headers.includes('content-type')),
    fundedSettlementsAttempted: 0,
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const { ARC_TESTNET_CHAIN_ID } = await import('../packages/shared/src/voucher.ts')
    const result = await probe(process.argv[2] ?? 'http://localhost:5173', 'eip155:' + ARC_TESTNET_CHAIN_ID)
    console.log(JSON.stringify(result, null, 2))
    if (!result.arcBatchedPaymentsAdvertised || !result.settlePreflightAllowsOrigin) process.exitCode = 1
  } catch (error) {
    console.error('Preflight incomplete.', error.message)
    process.exitCode = 2
  }
}
