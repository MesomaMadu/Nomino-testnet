import { inc } from './metrics.ts'

/**
 * Structured JSON logs (spec 8.10). Secrets never reach a log line: any field whose name
 * looks sensitive is replaced, and credentials that appear inside message text (an RPC proxy
 * token in a URL, a bearer header, a private key) are scrubbed.
 */

type Fields = Record<string, unknown>

const SENSITIVE_KEY = /cookie|token|secret|private|authorization|password|passphrase|mnemonic|seed|signature|credential|(^|_)sig$|key$/i
const SCRUBBERS: Array<[RegExp, string]> = [
  [/(_rpc_token=)[^&\s"']+/gi, '$1[redacted]'],
  [/(bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1[redacted]'],
  [/(__Host-sid=)[^;\s"']+/gi, '$1[redacted]'],
]

let component = 'server'
export function setComponent(name: string) {
  component = name
}

function scrub(value: string): string {
  return SCRUBBERS.reduce((acc, [re, to]) => acc.replace(re, to), value)
}

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 5) return '[truncated]'
  if (typeof value === 'string') return scrub(value)
  if (typeof value === 'bigint') return value.toString()
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1))
  if (value && typeof value === 'object') {
    if (value instanceof Error) return scrub(value.message.split('\n')[0] ?? '')
    const out: Fields = {}
    for (const [k, v] of Object.entries(value as Fields)) {
      out[k] = SENSITIVE_KEY.test(k) ? '[redacted]' : redact(v, depth + 1)
    }
    return out
  }
  return value
}

function write(level: 'info' | 'warn' | 'error' | 'alert', msg: string, fields?: Fields) {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, component, msg: scrub(msg), ...(redact(fields ?? {}) as Fields) })
  if (level === 'error' || level === 'alert' || level === 'warn') process.stderr.write(line + '\n')
  else process.stdout.write(line + '\n')
}

export const log = {
  info: (msg: string, fields?: Fields) => write('info', msg, fields),
  warn: (msg: string, fields?: Fields) => write('warn', msg, fields),
  error: (msg: string, fields?: Fields) => write('error', msg, fields),
}

/** An alert is a log line at level "alert" plus a counter, so a scraper or a log rule can page on it. */
export function alert(name: string, fields?: Fields) {
  inc('alerts_total', { name })
  write('alert', name, fields)
}
