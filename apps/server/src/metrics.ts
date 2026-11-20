import { createServer, type Server } from 'node:http'

/**
 * Minimal Prometheus-format registry (spec 8.11). No dependency, no per-user labels:
 * labels are small fixed sets (end reason, rejection reason) so cardinality stays bounded.
 * Served on a separate loopback port, never on the public API.
 */

type Labels = Record<string, string>
const key = (l?: Labels) => (l ? Object.entries(l).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}="${v.replace(/["\\\n]/g, '_')}"`).join(',') : '')

const counters = new Map<string, Map<string, number>>()
const gauges = new Map<string, Map<string, number>>()
const BUCKETS = [0.05, 0.1, 0.25, 0.5, 1, 2, 5]
interface Hist {
  buckets: number[]
  sum: number
  count: number
}
const histograms = new Map<string, Map<string, Hist>>()
const help = new Map<string, string>()

export function describe(name: string, text: string) {
  help.set(name, text)
}

export function inc(name: string, labels?: Labels, by = 1) {
  const m = counters.get(name) ?? new Map<string, number>()
  counters.set(name, m)
  m.set(key(labels), (m.get(key(labels)) ?? 0) + by)
}

export function setGauge(name: string, value: number, labels?: Labels) {
  const m = gauges.get(name) ?? new Map<string, number>()
  gauges.set(name, m)
  m.set(key(labels), value)
}

export function observe(name: string, seconds: number, labels?: Labels) {
  const m = histograms.get(name) ?? new Map<string, Hist>()
  histograms.set(name, m)
  const k = key(labels)
  const h: Hist = m.get(k) ?? { buckets: BUCKETS.map(() => 0), sum: 0, count: 0 }
  BUCKETS.forEach((b, i) => {
    if (seconds <= b) h.buckets[i] += 1
  })
  h.sum += seconds
  h.count += 1
  m.set(k, h)
}

export function counterValue(name: string, labels?: Labels): number {
  return counters.get(name)?.get(key(labels)) ?? 0
}

const line = (name: string, k: string, v: number) => `${name}${k ? `{${k}}` : ''} ${v}`

export function render(): string {
  const out: string[] = []
  const head = (name: string, type: string) => {
    if (help.has(name)) out.push(`# HELP ${name} ${help.get(name)}`)
    out.push(`# TYPE ${name} ${type}`)
  }
  for (const [name, m] of counters) {
    head(name, 'counter')
    for (const [k, v] of m) out.push(line(name, k, v))
  }
  for (const [name, m] of gauges) {
    head(name, 'gauge')
    for (const [k, v] of m) out.push(line(name, k, v))
  }
  for (const [name, m] of histograms) {
    head(name, 'histogram')
    for (const [k, h] of m) {
      const sep = k ? `${k},` : ''
      BUCKETS.forEach((b, i) => out.push(`${name}_bucket{${sep}le="${b}"} ${h.buckets[i]}`))
      out.push(`${name}_bucket{${sep}le="+Inf"} ${h.count}`)
      out.push(line(`${name}_sum`, k, h.sum))
      out.push(line(`${name}_count`, k, h.count))
    }
  }
  return out.join('\n') + '\n'
}

/** Loopback only: metrics describe load and failures, so they are not served to the internet. */
export function startMetricsServer(port: number): Server {
  const server = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/metrics') {
      res.writeHead(200, { 'content-type': 'text/plain; version=0.0.4', 'cache-control': 'no-store' })
      res.end(render())
    } else {
      res.writeHead(404).end()
    }
  })
  server.listen(port, '127.0.0.1')
  return server
}

describe('calls_active', 'Calls currently held in memory (ringing, connecting or active)')
describe('calls_ended_total', 'Calls that stopped, by reason')
describe('voucher_latency_seconds', 'Time from a tick to its accepted voucher')
describe('voucher_rejections_total', 'Vouchers refused, by reason')
describe('ws_connections', 'Open WebSocket connections')
describe('ws_drops_total', 'WebSocket connections closed by the server, by reason')
describe('settle_queue_waiting', 'Settlement jobs waiting or delayed')
describe('settle_queue_oldest_age_seconds', 'Age of the oldest waiting settlement job')
describe('settle_failures_total', 'Failed settlement attempts, by kind')
describe('settler_balance_usdc', 'Settler gas balance in USDC (display only)')
describe('rpc_requests_total', 'RPC requests, by outcome')
describe('indexer_lag_blocks', 'Latest block minus the indexer cursor')
describe('alerts_total', 'Alerts raised, by name')
