import { useState } from 'react'
import { Bell, Clock3, Mic, PhoneOutgoing, UserRoundPlus, Wallet, X } from 'lucide-react'
import { CALL } from '@shared/config/call'
import { dialTarget, formatId, rateFromMinute, usdc } from '@shared/nomino-id'
import type { Run } from './CallPanel'
import {
  amount,
  displayDate,
  duration,
  labelTarget,
  minuteRate,
  reasonLabel,
  safeTxUrl,
} from './workspace-format'
import type { Account, Recent, WorkspaceProps } from './workspace-types'

export function WalletCard({ actions, run }: { actions: WorkspaceProps; run: Run }) {
  return (
    <section className="ws-box ws-compact">
      <div className="ws-row">
        <h3>Wallet balance</h3>
        <Wallet size={18} />
      </div>
      <p className="ws-balance">
        {actions.balance == null ? '—' : usdc(BigInt(actions.balance))}
        <small>USDC</small>
      </p>
      <p className="ws-detail">
        {!actions.account
          ? 'Sign in to see your balance.'
          : !actions.account.address
            ? 'Connect your embedded wallet to see test funds.'
            : actions.balance == null
              ? 'Balance is unavailable.'
              : 'Test funds on Arc Testnet.'}
      </p>
      {actions.account && !actions.account.address && actions.onSetupWallet && (
        <button className="ws-secondary" onClick={() => void run(actions.onSetupWallet)}>
          Set up wallet
        </button>
      )}
      {actions.account?.address && actions.onAddFunds && (
        <button className="ws-secondary" onClick={() => void run(actions.onAddFunds)}>
          Add funds
        </button>
      )}
    </section>
  )
}

export function RecentList({ rows, onDial }: { rows: Recent[]; onDial: (target: string) => void }) {
  return (
    <ul className="ws-list">
      {rows.map((row) => (
        <li key={row.id}>
          <span className={'ws-list-icon ' + (row.direction === 'outgoing' ? '' : 'incoming')}>
            <PhoneOutgoing size={17} />
          </span>
          <div className="ws-list-main">
            <strong>{labelTarget(row.peer)}</strong>
            <small>
              {row.reason === 'no_answer' && row.direction === 'incoming'
                ? 'Missed call'
                : reasonLabel(row.reason)}{' '}
              · {displayDate(row.at)}
            </small>
          </div>
          {row.amount != null && <span className="ws-list-number">{amount(row.amount)}</span>}
          {dialTarget(row.peer) && (
            <button
              className="ws-light"
              aria-label={'Call back ' + labelTarget(row.peer)}
              onClick={() => onDial(row.peer)}
            >
              <PhoneOutgoing size={15} />
              Call back
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

export function RecentEmpty({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="ws-empty">
      <span className="ws-empty-icon">
        <Clock3 size={21} />
      </span>
      <div>
        <strong>{signedIn ? 'No calls yet' : 'Your call history is private'}</strong>
        <p>
          {signedIn
            ? 'Your incoming, outgoing and missed calls appear here.'
            : 'Sign in to see your incoming, outgoing and missed calls.'}
        </p>
      </div>
    </div>
  )
}

export function ContactsPanel({
  actions,
  run,
  onDial,
}: {
  actions: WorkspaceProps
  run: Run
  onDial: (target: string) => void
}) {
  const [target, setTarget] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const contacts = actions.contacts ?? []
  return (
    <section className="ws-box">
      <h2>Your contacts</h2>
      <p className="ws-intro">People you add here can call you for free.</p>
      {actions.account && actions.onAddContact && (
        <form
          className="ws-stack"
          onSubmit={(e) => {
            e.preventDefault()
            const recipient = dialTarget(target)
            if (!recipient) {
              setError('Enter a valid Nomino ID or @handle.')
              return
            }
            setError('')
            setBusy(true)
            void run(async () => {
              await actions.onAddContact?.(recipient)
              setTarget('')
            }, 'Contact saved.').finally(() => setBusy(false))
          }}
        >
          <label htmlFor="ws-add-contact">Nomino ID or handle</label>
          <div className="ws-input-action">
            <input
              id="ws-add-contact"
              required
              maxLength={48}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="XXXX-XXXX-XXXX or @handle"
            />
            <button className="ws-primary" disabled={busy}>
              <UserRoundPlus size={16} />
              Add
            </button>
          </div>
          {error && (
            <p role="alert" className="ws-error">
              {error}
            </p>
          )}
        </form>
      )}
      {contacts.length ? (
        <ul className="ws-list">
          {contacts.map((c) => (
            <li key={c.nominoId}>
              <div className="ws-list-main">
                <strong>{c.displayName || (c.handle ? '@' + c.handle : formatId(c.nominoId))}</strong>
                <small>{formatId(c.nominoId)}</small>
              </div>
              <button className="ws-secondary" onClick={() => onDial(c.nominoId)}>
                Call
              </button>
              {actions.onRemoveContact && (
                <button
                  className="ws-light"
                  aria-label={'Remove ' + formatId(c.nominoId)}
                  onClick={() => void run(() => actions.onRemoveContact!(c.nominoId), 'Contact removed.')}
                >
                  <X size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="ws-empty">
          <UserRoundPlus size={22} />
          <p>{actions.account ? 'Your contact list is empty.' : 'Sign in to manage your contacts.'}</p>
        </div>
      )}
    </section>
  )
}

export function RateForm({ account, actions, run }: { account: Account; actions: WorkspaceProps; run: Run }) {
  const effective = account.ratePerSecond ?? String(CALL.DEFAULT_RATE_PER_SECOND)
  const [handle, setHandle] = useState(account.handle ?? '')
  const [displayName, setDisplayName] = useState(account.displayName ?? '')
  const [price, setPrice] = useState(usdc(BigInt(effective) * 60n))
  const [busy, setBusy] = useState(false)
  const rate = rateFromMinute(price)
  return (
    <section className="ws-box">
      <h2>{account.rateConfirmed === false ? 'Confirm your rate' : 'Your calling profile'}</h2>
      <p className="ws-intro">Choose the price people see when they call you.</p>
      <form
        className="ws-stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (rate === null || !actions.onSaveProfile) return
          setBusy(true)
          void run(
            () =>
              actions.onSaveProfile!({
                handle: handle.trim().toLowerCase(),
                displayName: displayName.trim(),
                ratePerSecond: rate.toString(),
              }),
            'Calling profile saved.',
          ).finally(() => setBusy(false))
        }}
      >
        <label htmlFor="ws-handle">
          Handle <small>Optional</small>
        </label>
        <input
          id="ws-handle"
          autoCapitalize="none"
          autoComplete="off"
          value={handle}
          maxLength={20}
          pattern="[a-zA-Z0-9_]{3,20}"
          placeholder="Your handle"
          onChange={(e) => setHandle(e.target.value)}
        />
        <label htmlFor="ws-display">
          Display name <small>Optional</small>
        </label>
        <input
          id="ws-display"
          maxLength={CALL.DISPLAY_NAME_MAX}
          value={displayName}
          placeholder="Your display name"
          onChange={(e) => setDisplayName(e.target.value)}
        />
        <label htmlFor="ws-price">USDC per minute</label>
        <input
          id="ws-price"
          inputMode="decimal"
          required
          value={price}
          aria-describedby="ws-effective"
          onChange={(e) => setPrice(e.target.value)}
        />
        <p id="ws-effective" className="ws-detail">
          {rate === null
            ? 'Enter a price within the supported range.'
            : (rate === CALL.DEFAULT_RATE_PER_SECOND ? 'Default rate · ' : 'Effective rate · ') +
              minuteRate(String(rate))}
        </p>
        <button className="ws-primary" disabled={!actions.onSaveProfile || rate === null || busy}>
          {account.rateConfirmed === false ? 'Confirm rate' : 'Save profile'}
        </button>
      </form>
    </section>
  )
}
export function DevicePanel({ run }: { run: Run }) {
  const [checked, setChecked] = useState(false)
  return (
    <section className="ws-box ws-compact">
      <div className="ws-row">
        <h3>Microphone</h3>
        <Mic size={18} />
      </div>
      <p className="ws-intro">
        Your browser will ask for microphone access. This check releases it immediately.
      </p>
      <button
        className="ws-secondary"
        onClick={() =>
          void run(async () => {
            if (!navigator.mediaDevices?.getUserMedia)
              throw Error('Microphone access needs HTTPS or localhost in a supported browser.')
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
            stream.getTracks().forEach((t) => t.stop())
            setChecked(true)
          }, 'Microphone ready.')
        }
      >
        {checked ? 'Check again' : 'Check microphone'}
      </button>
    </section>
  )
}

export function NotificationsPanel({ actions, run }: { actions: WorkspaceProps; run: Run }) {
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const installed =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  const needsHomeScreen = ios && !installed
  const supported = 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator
  const denied = supported && Notification.permission === 'denied'
  const hint = needsHomeScreen
    ? 'In Safari, use Share, then Add to Home Screen. Open Nomino from that icon to enable call notifications.'
    : !supported
      ? 'This browser does not support call notifications.'
      : denied
        ? 'Allow notifications in this site’s browser settings, then try again.'
        : 'Receive a browser notification when a call comes in. Open Nomino to answer.'
  const granted = supported && Notification.permission === 'granted'
  const isEnabled = saved || granted
  return (
    <section className="flex flex-col justify-between rounded-[24px] border border-hair bg-white p-6 shadow-[0_1px_2px_rgba(29,35,48,0.03)]">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <span
            className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${
              isEnabled
                ? 'bg-goodSoft text-good'
                : denied
                  ? 'bg-badSoft text-bad'
                  : 'bg-[#eaf1ff] text-brand'
            }`}
          >
            <Bell size={19} strokeWidth={1.8} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-ink">Call notifications</h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  isEnabled
                    ? 'bg-goodSoft text-good'
                    : denied
                      ? 'bg-badSoft text-bad'
                      : 'bg-canvas text-mute'
                }`}
              >
                {isEnabled ? 'Enabled' : denied ? 'Blocked' : 'Off'}
              </span>
            </div>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-body">{hint}</p>
          </div>
        </div>
      </div>

      {supported && !needsHomeScreen && !denied && (
        <div className="mt-5 flex items-center justify-between gap-3 border-t border-hair pt-4">
          <span className="text-[12px] text-mute">
            {isEnabled ? 'Incoming call alerts are active on this device.' : 'Instant ring alerts even in background tabs.'}
          </span>
          <button
            type="button"
            className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-5 text-[13px] font-semibold transition-colors disabled:opacity-55 ${
              isEnabled
                ? 'border border-hair bg-canvas text-ink'
                : 'bg-ink text-white hover:bg-inkHover'
            }`}
            disabled={busy || isEnabled}
            onClick={() => {
              setBusy(true)
              void run(async () => {
                await actions.onEnableNotifications?.()
                setSaved(true)
              }, 'Call notifications enabled.').finally(() => setBusy(false))
            }}
          >
            <Bell size={14} strokeWidth={1.8} />
            {isEnabled ? 'Notifications enabled' : busy ? 'Enabling…' : 'Enable notifications'}
          </button>
        </div>
      )}
    </section>
  )
}

export function EarningsPanel({ actions, run }: { actions: WorkspaceProps; run: Run }) {
  const rows = (actions.recents ?? []).filter(
    (r) => r.direction === 'incoming' && r.amount != null && r.settled != null,
  )
  const [range, setRange] = useState('week')
  const [todayStart] = useState(() => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    return d.getTime()
  })
  const start = new Date(todayStart)
  if (range === 'week') start.setDate(start.getDate() - 6)
  const filtered = rows.filter((r) => range === 'all' || Date.parse(r.at) >= start.getTime())
  const sum = (settled: boolean) =>
    filtered.reduce((n, r) => n + (r.settled === settled ? BigInt(r.amount!) : 0n), 0n)
  function exportCsv() {
    const cell = (s: string) => '"' + (/^[=+\-@\t\r]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"'
    const records = [
      ['Peer', 'Date', 'Seconds', 'USDC', 'Status', 'Settlement'],
      ...filtered.map((r) => [
        labelTarget(r.peer),
        r.at,
        String(r.seconds ?? 0),
        usdc(BigInt(r.amount!)),
        r.settled ? 'Settled' : 'Pending',
        safeTxUrl(r.txUrl) ?? '',
      ]),
    ]
    const url = URL.createObjectURL(
      new Blob([records.map((row) => row.map(cell).join(',')).join('\r\n')], {
        type: 'text/csv;charset=utf-8',
      }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = 'nomino-earnings.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <section className="ws-box">
      <div className="ws-row">
        <h2>Call earnings</h2>
        <select aria-label="Earnings period" value={range} onChange={(e) => setRange(e.target.value)}>
          <option value="today">Today</option>
          <option value="week">Last 7 days</option>
          <option value="all">All time</option>
        </select>
      </div>
      {actions.account && actions.recents ? (
        <>
          <dl className="ws-facts">
            <div>
              <dt>Settled</dt>
              <dd>{amount(String(sum(true)))}</dd>
            </div>
            <div>
              <dt>Pending</dt>
              <dd>{amount(String(sum(false)))}</dd>
            </div>
          </dl>
          {filtered.length ? (
            <>
              <ul className="ws-list">
                {filtered.map((r) => (
                  <li key={r.id}>
                    <div className="ws-list-main">
                      <strong>{labelTarget(r.peer)}</strong>
                      <small>
                        {displayDate(r.at)} · {duration(r.seconds)} · {r.settled ? 'Settled' : 'Pending'}
                      </small>
                    </div>
                    <strong>{amount(r.amount!)}</strong>
                    {safeTxUrl(r.txUrl) && (
                      <a
                        className="ws-link"
                        href={safeTxUrl(r.txUrl)}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        Receipt
                      </a>
                    )}
                  </li>
                ))}
              </ul>
              <button className="ws-secondary" onClick={() => void run(exportCsv)}>
                Export CSV
              </button>
            </>
          ) : (
            <p className="ws-detail">No settlement records for this period.</p>
          )}
        </>
      ) : (
        <p className="ws-intro">
          {actions.account
            ? 'Your settlement history is unavailable.'
            : 'Sign in to view your private earnings and settlement records.'}
        </p>
      )}
    </section>
  )
}
