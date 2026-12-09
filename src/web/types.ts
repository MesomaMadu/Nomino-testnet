/** View-model types for the web dashboard. The containers build these from live data; the design preview builds them from samples. */

export type WebPage = 'overview' | 'calls' | 'wallet' | 'account'
export type RangeId = '24h' | '7d' | '30d' | 'all'
export type CallKind = 'outgoing' | 'incoming' | 'missed'
export type CallFilter = 'all' | CallKind

export interface WebCallRow {
  id: string
  /** What the other person is called here: a username, or a shortened address. */
  name: string
  /** Set when `name` is a username that can be dialled again. */
  handle: string | null
  avatarUrl?: string | null
  when: string
  duration: string
  amount: string
  tone: 'pay' | 'earn' | 'none'
  kind: CallKind
  /** "settled", "locked" and so on, as the server reports it. */
  state: string
  canReclaim: boolean
  sessionId?: `0x${string}`
  links: { label: string; url: string }[]
}

export interface Series {
  labels: string[]
  spent: number[]
  earned: number[]
}
export type SeriesByRange = Record<RangeId, Series>

export interface AlertItem {
  id: string
  tone: 'warn' | 'info'
  title: string
  body: string
  /** Where it takes you. */
  page?: WebPage
}

export interface ContactItem {
  name: string
  sub: string
  handle: string | null
  avatarUrl?: string | null
  online?: boolean
}
