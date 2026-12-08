import { useEffect, useMemo, useState } from 'react'
import { arcTestnet } from 'viem/chains'
import { toast } from 'sonner'
import { formatId } from '@shared/nomino-id'
import { shortAddr } from '@/lib/format'
import { CallsView, HomeView, WalletView, type CallFilter, type CallRowView } from '@/ui/app-screens'
import { BottomNav, Pill, type Tab } from '@/ui/kit'
import { SheetPresence, Slides } from '@/ui/motion'
import { amount, duration, labelTarget, reasonLabel, safeTxUrl } from '@/web/workspace-format'
import type { Account, Contact, Recent, WebCall } from '@/web/workspace-types'
import { MobileAccountSheet } from './MobileAccountSheet'
import { MobileCallSheet } from './MobileCallSheet'
import { MobileDialSheet } from './MobileDialSheet'

const TAB_ORDER: Record<Tab, number> = { home: 0, calls: 1, wallet: 2 }
const FAUCET = 'https://faucet.circle.com'

function greetingNow() {
  const h = new Date().getHours()
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

function dateLabelNow() {
  return new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })
}

function toCallRow(r: Recent): CallRowView {
  const secs = r.seconds ?? 0
  const completed = r.reason === 'completed' || secs > 0
  const kind: CallRowView['kind'] = completed ? r.direction : 'missed'
  const num = Number(r.amount ?? 0)
  const tone: CallRowView['tone'] = num > 0 ? (r.direction === 'incoming' ? 'earn' : 'pay') : 'none'
  const detail = completed
    ? `${r.direction === 'incoming' ? 'Incoming' : 'Outgoing'} · ${duration(secs)}`
    : reasonLabel(r.reason)
  return {
    id: r.id,
    name: labelTarget(r.peer),
    when: new Date(r.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
    kind,
    detail,
    amount: num > 0 ? `${r.direction === 'incoming' ? '+' : ''}${amount(r.amount ?? '0')}` : 'Free',
    tone,
    unsettled: false,
    canReclaim: false,
    explorerUrl: safeTxUrl(r.txUrl) ?? null,
  }
}

export interface MobileWorkspaceProps {
  account: Account
  balance: string | undefined
  contacts: Contact[]
  recents: Recent[]
  call: WebCall | null
  notice: string | null
  wrongChain: boolean
  onSwitch: () => Promise<void>
  onExport: () => Promise<void>
  onCall: (target: string) => Promise<void>
  onDelivered: (callId: string) => void
  onAccept: () => Promise<void>
  onDecline: () => void
  onMute: () => void
  speaker: boolean
  onSpeaker: () => void
  onEnd: () => void
  onDismiss: () => void
  onSaveProfile: (p: { handle: string; displayName: string; ratePerSecond: string }) => Promise<void>
  onAddContact: (target: string) => Promise<void>
  onRemoveContact: (target: string) => Promise<void>
  onReport: (callId: string, note: string) => Promise<void>
  onBlock: (callId: string) => Promise<void>
  onSignOut: () => Promise<void>
}

export function MobileWorkspace(p: MobileWorkspaceProps) {
  const [tab, setTab] = useState<Tab>('home')
  const [filter, setFilter] = useState<CallFilter>('all')
  const [query, setQuery] = useState('')
  const [copied, setCopied] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [dialTargetInitial, setDialTargetInitial] = useState<string | null>(() =>
    sessionStorage.getItem('nomino:pending-target'),
  )
  const [minimizedCallId, setMinimizedCallId] = useState<string | null>(null)

  useEffect(() => {
    sessionStorage.removeItem('nomino:pending-target')
  }, [])

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(t)
  }, [copied])

  const inCall = Boolean(p.call && p.call.phase !== 'ended')
  const isIncoming = p.call?.direction === 'incoming' && (p.call.phase === 'calling' || p.call.phase === 'ringing')
  const minimized = Boolean(inCall && !isIncoming && minimizedCallId === p.call?.id)
  const showCallSheet = Boolean(p.call && !minimized)

  const rows = useMemo(() => p.recents.map(toCallRow), [p.recents])
  const filteredRows = useMemo(
    () =>
      rows.filter(
        (r) =>
          (filter === 'all' || r.kind === filter) &&
          (!query.trim() || r.name.toLowerCase().includes(query.trim().toLowerCase())),
      ),
    [rows, filter, query],
  )

  const [today] = useState(() => new Date().toDateString())
  const todayCompleted = p.recents.filter(
    (r) => new Date(r.at).toDateString() === today && (r.reason === 'completed' || (r.seconds ?? 0) > 0),
  )
  const spentToday = todayCompleted
    .filter((r) => r.direction === 'outgoing')
    .reduce((n, r) => n + Number(r.amount ?? 0) / 1e6, 0)

  const recentCards = useMemo(() => {
    const seen = new Set<string>()
    const list: { name: string; sub: string; onCall: () => void }[] = []
    for (const c of p.contacts) {
      if (seen.has(c.nominoId)) continue
      seen.add(c.nominoId)
      list.push({
        name: c.displayName || (c.handle ? `@${c.handle}` : labelTarget(c.nominoId)),
        sub: 'Saved contact · Free',
        onCall: () => setDialTargetInitial(c.nominoId),
      })
    }
    for (const r of p.recents) {
      if (seen.has(r.peer)) continue
      seen.add(r.peer)
      list.push({
        name: labelTarget(r.peer),
        sub: `${r.direction === 'incoming' ? 'Incoming' : 'Outgoing'} · ${duration(r.seconds)}`,
        onCall: () => setDialTargetInitial(r.peer),
      })
      if (list.length >= 7) break
    }
    return list.slice(0, 7)
  }, [p.contacts, p.recents])

  const balanceStr = p.balance != null ? (Number(p.balance) / 1e6).toFixed(2) : '—'

  function changeTab(next: Tab) {
    window.scrollTo({ top: 0 })
    setTab(next)
  }

  async function copyText(text: string, message: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      toast.success(message)
    } catch {
      toast.error('Could not copy to clipboard.')
    }
  }

  return (
    <>
      <Slides id={tab} order={TAB_ORDER[tab]}>
        {tab === 'home' && (
          <HomeView
            dateLabel={dateLabelNow()}
            greeting={greetingNow()}
            handle={p.account.handle ? `@${p.account.handle}` : formatId(p.account.nominoId)}
            live={
              inCall && p.call
                ? {
                    peer: labelTarget(p.call.peer),
                    time: p.call.phase === 'active' ? duration(p.call.seconds) : p.call.phase,
                    onOpen: () => setMinimizedCallId(null),
                  }
                : null
            }
            escrow="0.00"
            spent={spentToday.toFixed(2)}
            spentNote={`${todayCompleted.length} ${todayCompleted.length === 1 ? 'call' : 'calls'}`}
            recent={recentCards}
            onMenu={() => setMenuOpen((o) => !o)}
            menu={
              menuOpen && (
                <>
                  <button
                    type="button"
                    aria-label="Close menu"
                    className="fixed inset-0 z-20 cursor-default"
                    onClick={() => setMenuOpen(false)}
                  />
                  <div className="absolute left-5 top-[76px] z-30 w-60 rounded-card bg-white p-2 shadow-nav">
                    <button
                      type="button"
                      className="block h-11 w-full rounded-xl px-3 text-left text-[15px] font-medium hover:bg-canvas"
                      onClick={() => {
                        setMenuOpen(false)
                        setAccountOpen(true)
                      }}
                    >
                      Account, ID &amp; Contacts
                    </button>
                    <button
                      type="button"
                      className="block h-11 w-full rounded-xl px-3 text-left text-[15px] font-medium hover:bg-canvas"
                      onClick={() => {
                        setMenuOpen(false)
                        void copyText(formatId(p.account.nominoId), 'Nomino ID copied.')
                      }}
                    >
                      Copy Nomino ID
                    </button>
                    <button
                      type="button"
                      className="block h-11 w-full rounded-xl px-3 text-left text-[15px] font-medium text-bad hover:bg-canvas"
                      onClick={() => {
                        setMenuOpen(false)
                        void p.onSignOut().catch((e) => toast.error(e instanceof Error ? e.message : 'Sign-out failed.'))
                      }}
                    >
                      Sign out
                    </button>
                  </div>
                </>
              )
            }
          >
            {p.notice && (
              <p role="status" className="rounded-card bg-white p-3.5 text-sm text-body shadow-sm">
                {p.notice}
              </p>
            )}

            <div className="rounded-card bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-medium uppercase tracking-wide text-mute">Your Nomino ID</div>
                  <div className="mono mt-0.5 truncate text-[15px] font-semibold">{formatId(p.account.nominoId)}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setAccountOpen(true)}
                  className="shrink-0 rounded-full bg-canvas px-3.5 py-2 text-xs font-semibold text-ink"
                >
                  ID &amp; Contacts
                </button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Pill tone={p.account.rateConfirmed ? 'good' : 'bad'}>
                  {p.account.rateConfirmed ? 'Ready for calls' : 'Confirm rate to call'}
                </Pill>
                <Pill tone="neutral">{p.contacts.length} {p.contacts.length === 1 ? 'contact' : 'contacts'}</Pill>
              </div>
              <p className="mt-2.5 text-xs text-mute">Keep Nomino open to receive incoming calls.</p>
            </div>
          </HomeView>
        )}

        {tab === 'calls' && (
          <CallsView
            rows={filteredRows}
            filter={filter}
            onFilter={setFilter}
            query={query}
            onQuery={setQuery}
            onReclaim={() => undefined}
            reclaimBusy={false}
          />
        )}

        {tab === 'wallet' && (
          <WalletView
            addressShort={shortAddr(p.account.address)}
            copied={copied}
            onCopy={() => p.account.address && void copyText(p.account.address, 'Wallet address copied.')}
            balance={balanceStr}
            network={arcTestnet.name}
            escrow="0.00"
            inCall={p.call?.phase === 'active'}
            activity={rows
              .filter((r) => r.tone !== 'none')
              .map((r) => ({
                id: r.id,
                title: r.name,
                when: r.when,
                amount: r.amount,
                tone: r.tone === 'earn' ? 'earn' : 'pay',
              }))}
            onAddFunds={() => window.open(FAUCET, '_blank', 'noopener,noreferrer')}
            onReceive={() => p.account.address && void copyText(p.account.address, 'Wallet address copied.')}
            onExport={() =>
              void p.onExport().catch((e) => toast.error(e instanceof Error ? e.message : 'Could not export key.'))
            }
            wrongChain={p.wrongChain}
            switching={switching}
            onSwitch={() => {
              setSwitching(true)
              void p
                .onSwitch()
                .catch((e) => toast.error(e instanceof Error ? e.message : 'Network switch failed.'))
                .finally(() => setSwitching(false))
            }}
          />
        )}
      </Slides>

      <BottomNav
        tab={tab}
        onTab={changeTab}
        onNewCall={() => {
          if (inCall) setMinimizedCallId(null)
          else setDialTargetInitial('')
        }}
      />

      <SheetPresence show={accountOpen && !showCallSheet} id="mobile-account">
        <MobileAccountSheet
          account={p.account}
          contacts={p.contacts}
          onSaveProfile={p.onSaveProfile}
          onAddContact={p.onAddContact}
          onRemoveContact={p.onRemoveContact}
          onSignOut={p.onSignOut}
          onClose={() => setAccountOpen(false)}
        />
      </SheetPresence>

      <SheetPresence show={dialTargetInitial !== null && !showCallSheet && !accountOpen} id="mobile-dial">
        <MobileDialSheet
          initial={dialTargetInitial ?? ''}
          contacts={p.contacts}
          rateConfirmed={Boolean(p.account.rateConfirmed)}
          onOpenAccount={() => setAccountOpen(true)}
          onCall={p.onCall}
          onClose={() => setDialTargetInitial(null)}
        />
      </SheetPresence>

      <SheetPresence show={showCallSheet} id="mobile-call">
        {p.call && (
          <MobileCallSheet
            call={p.call}
            notice={p.notice}
            onDelivered={p.onDelivered}
            onAccept={p.onAccept}
            onDecline={p.onDecline}
            onMute={p.onMute}
            speaker={p.speaker}
            onSpeaker={p.onSpeaker}
            onEnd={p.onEnd}
            onMinimize={() => setMinimizedCallId(p.call?.id ?? null)}
            onDismiss={p.onDismiss}
            onCallBack={(peer) => setDialTargetInitial(peer)}
            onReport={p.onReport}
            onBlock={p.onBlock}
          />
        )}
      </SheetPresence>
    </>
  )
}
