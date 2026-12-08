import { StrictMode, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import '../index.css'
import type { CallForm } from '@/hooks/useCallForm'
import type { DeviceTest } from '@/hooks/useDeviceTest'
import type { GetPaid } from '@/hooks/useGetPaid'
import type { SetupChecklist } from '@/hooks/useSetupChecklist'
import type { CallDescription } from '@/lib/call-view'
import { Slides } from '@/ui/motion'
import { Dashboard } from '@/web/Dashboard'
import { WebAuthShell, type WebAuthStage } from '@/web/WebAuthShell'
import { WebDoneView, WebUsernameView, WebVerifyView, WebWalletSetupView, WebWelcomeView, type WalletChoice } from '@/web/auth-views'
import type { AlertItem, CallFilter, Series, SeriesByRange, WebCallRow, WebPage } from '@/web/types'

/** Interactive preview of the web version with sample data. The real web app (src/web/WebApp.tsx) feeds the same views from live hooks. */

type Step = WebAuthStage | 'app'
const ORDER: Record<WebAuthStage, number> = { welcome: 0, verify: 1, username: 2, wallet: 3, done: 4 }

const PEOPLE: Record<string, { rate: number; available: boolean }> = {
  lara: { rate: 0.0042, available: true },
  ada: { rate: 0.003, available: true },
  tobi: { rate: 0.003, available: false },
}

function makeSeries(n: number, labels: string[], spentTotal: number, earnedTotal: number): Series {
  const curve = (total: number, seed: number) => {
    let acc = 0
    const raw = Array.from({ length: n }, (_, i) => Math.max(0.05, Math.abs(Math.sin(i * 1.7 + seed)) + (i > n * 0.4 ? 0.8 : 0.1)))
    const sum = raw.reduce((a, b) => a + b, 0)
    return raw.map((r) => (acc += (r / sum) * total))
  }
  return { labels, spent: curve(spentTotal, 1), earned: curve(earnedTotal, 4) }
}
const hours = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}:00`)
const days7 = ['Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed']
const days30 = Array.from({ length: 30 }, (_, i) => `${String(((i + 12) % 30) + 1).padStart(2, '0')} ${i < 18 ? 'Oct' : 'Nov'}`)
const weeks = ['Aug', '', 'Sep', '', '', 'Oct', '', '', 'Nov', '', '', 'Now']
const SERIES: SeriesByRange = {
  '24h': makeSeries(24, hours, 0.84, 0.51),
  '7d': makeSeries(7, days7, 1.9, 1.12),
  '30d': makeSeries(30, days30, 4.6, 3.2),
  all: makeSeries(12, weeks, 9.8, 6.4),
}

const link = (label: string) => ({ label, url: 'https://example.com' })
const ROWS: WebCallRow[] = [
  {
    id: '1',
    name: '@lara',
    handle: 'lara',
    when: 'Today · 08:15',
    duration: '06:42',
    amount: '0.27 USDC',
    tone: 'pay',
    kind: 'outgoing',
    state: 'settled',
    canReclaim: false,
    sessionId: '0x01',
    links: [link('Budget locked'), link('Settled')],
  },
  {
    id: '2',
    name: '@ada',
    handle: 'ada',
    when: 'Yesterday · 19:30',
    duration: '12:05',
    amount: '+0.51 USDC',
    tone: 'earn',
    kind: 'incoming',
    state: 'settled',
    canReclaim: false,
    sessionId: '0x02',
    links: [link('Payment claimed'), link('Settled')],
  },
  {
    id: '3',
    name: '@tobi',
    handle: 'tobi',
    when: '09 Nov · 14:10',
    duration: '03:18',
    amount: '0.10 USDC',
    tone: 'pay',
    kind: 'outgoing',
    state: 'locked',
    canReclaim: true,
    sessionId: '0x03',
    links: [link('Budget locked')],
  },
  {
    id: '4',
    name: '@mia',
    handle: 'mia',
    when: '08 Nov · 11:02',
    duration: '–',
    amount: 'No charge',
    tone: 'none',
    kind: 'missed',
    state: 'settled',
    canReclaim: false,
    sessionId: '0x04',
    links: [],
  },
  {
    id: '5',
    name: '@lara',
    handle: 'lara',
    when: '06 Nov · 21:44',
    duration: '22:10',
    amount: '0.93 USDC',
    tone: 'pay',
    kind: 'outgoing',
    state: 'settled',
    canReclaim: false,
    sessionId: '0x05',
    links: [link('Settled')],
  },
  {
    id: '6',
    name: '0x4f2a...91cd',
    handle: null,
    when: '04 Nov · 09:20',
    duration: '04:55',
    amount: '+0.15 USDC',
    tone: 'earn',
    kind: 'incoming',
    state: 'settled',
    canReclaim: false,
    sessionId: '0x06',
    links: [link('Settled')],
  },
]

const ALERTS: AlertItem[] = [
  { id: 'reclaim', tone: 'warn', title: '1 call to reclaim', body: 'A call never settled. You can take the unused budget back.', page: 'calls' },
  { id: 'callee', tone: 'info', title: 'Not set up to take calls', body: 'Set a rate, register the settler and switch availability on.', page: 'account' },
]

const SCREENS: { id: string; label: string }[] = [
  { id: 'welcome', label: '1 Welcome' },
  { id: 'verify', label: '2 Check your email' },
  { id: 'username', label: '3 Username' },
  { id: 'wallet-setup', label: '4 Wallet setup' },
  { id: 'done', label: '5 All set' },
  { id: 'overview', label: '6 Overview' },
  { id: 'calls', label: '7 Calls' },
  { id: 'wallet', label: '8 Wallet' },
  { id: 'account', label: '9 Account' },
  { id: 'new-call', label: '10 New call' },
  { id: 'in-call', label: '11 Live call' },
  { id: 'incoming', label: '12 Incoming call' },
]

function App() {
  const [step, setStep] = useState<Step>('welcome')
  const [page, setPage] = useState<WebPage>('overview')
  const [email, setEmail] = useState('you@example.com')
  const [resendIn, setResendIn] = useState(42)
  const [username, setUsername] = useState('')
  const [choice, setChoice] = useState<WalletChoice>('create')
  const [key, setKey] = useState('')
  const [picker, setPicker] = useState(false)

  const [dialogOpen, setDialogOpen] = useState(false)
  const [handle, setHandle] = useState('lara')
  const [budget, setBudget] = useState('10')
  const [ack, setAck] = useState(true)
  const [relay, setRelay] = useState(false)
  const [phase, setPhase] = useState<'idle' | 'preparing' | 'in-call' | 'incoming'>('idle')
  const [muted, setMuted] = useState(false)
  const [seconds, setSeconds] = useState(134)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<CallFilter>('all')
  const [copied, setCopied] = useState(false)

  const [rate, setRate] = useState('4200')
  const [settler, setSettler] = useState(false)
  const [available, setAvailable] = useState(false)
  const [running, setRunning] = useState(false)
  const [tested, setTested] = useState<DeviceTest['result']>(null)

  useEffect(() => {
    if (step !== 'verify' || resendIn <= 0) return
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000)
    return () => clearTimeout(t)
  }, [step, resendIn])
  useEffect(() => {
    if (phase !== 'in-call') return
    const t = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [phase])
  useEffect(() => {
    if (phase !== 'preparing') return
    const t = setTimeout(() => {
      setSeconds(0)
      setPhase('in-call')
    }, 2200)
    return () => clearTimeout(t)
  }, [phase])

  function show(id: string) {
    setPicker(false)
    setDialogOpen(false)
    setPhase('idle')
    if (['welcome', 'verify', 'username', 'done'].includes(id)) setStep(id as Step)
    else if (id === 'wallet-setup') setStep('wallet')
    else {
      setStep('app')
      if (['overview', 'calls', 'wallet', 'account'].includes(id)) setPage(id as WebPage)
      if (id === 'new-call') setDialogOpen(true)
      if (id === 'in-call') {
        setHandle('lara')
        setSeconds(134)
        setPhase('in-call')
      }
      if (id === 'incoming') setPhase('incoming')
    }
  }

  const person = PEOPLE[handle]
  const rateNum = person?.rate ?? 0
  const budgetNum = Number(budget) || 0
  const budgetOk = budgetNum >= 1 && budgetNum <= 50
  const form: CallForm = {
    handle,
    setHandle,
    target: person
      ? {
          name: `@${handle}`,
          sub: person.available ? 'Taking calls' : 'Not taking calls',
          available: person.available,
          rate: rateNum.toFixed(4),
          perMinute: (rateNum * 60).toFixed(4),
        }
      : null,
    budget,
    setBudget,
    budgetError: budget && !budgetOk ? 'Budget must be between 1.00 and 50 USDC for this person.' : null,
    chips: ['5', '10', '20'],
    lasts: rateNum > 0 && budgetOk ? `${Math.floor(budgetNum / rateNum / 60)} min` : null,
    blockSeconds: 5,
    ringSeconds: 30,
    relayOnly: relay,
    setRelayOnly: setRelay,
    ack,
    setAck,
    secure: true,
    escrowReady: true,
    canStart: Boolean(person?.available) && budgetOk && ack,
    start: () => {
      setDialogOpen(false)
      setPhase('preparing')
    },
    reset: (h) => {
      setHandle(h)
      setBudget('')
    },
  }

  const mmss = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
  const owed = rateNum * seconds
  const call: CallDescription | null =
    phase === 'idle'
      ? null
      : {
          phase,
          phaseLabel: phase === 'preparing' ? 'Getting ready' : phase === 'incoming' ? 'Incoming call' : 'In call',
          peer: phase === 'incoming' ? '@ada' : `@${handle}`,
          step: phase === 'preparing' ? 'Locking your budget in escrow…' : phase === 'incoming' ? 'You earn 0.1800 USDC per minute' : null,
          clock: mmss,
          showClock: phase === 'in-call',
          connection: phase === 'in-call' ? { label: 'Audio connected', tone: 'good' } : null,
          meters:
            phase === 'in-call'
              ? [
                  { label: 'Rate / min', value: (rateNum * 60).toFixed(4) },
                  { label: 'Owed so far', value: owed.toFixed(4) },
                  { label: 'Budget left', value: Math.max(0, budgetNum - owed).toFixed(4) },
                ]
              : [],
          status: phase === 'in-call' ? { text: 'Payments are up to date.', alert: false } : null,
          notice: null,
          muted,
          isCaller: phase !== 'incoming',
        }

  const getPaid: GetPaid = {
    handle: username || 'kingvilly',
    rate,
    setRate,
    rateOk: /^[1-9][0-9]{0,12}$/.test(rate),
    saved: rate === '4200',
    perSecondText: (Number(rate) / 1_000_000).toFixed(6),
    perMinuteText: ((Number(rate) * 60) / 1_000_000).toFixed(4),
    busy: null,
    save: () => undefined,
    registerSettler: () => {
      setSettler(true)
    },
    toggle: (v) => {
      setAvailable(v)
    },
    settlerAddress: '0x9a3c...e712',
    deployed: true,
    settlerReady: settler,
    available,
    canToggle: settler || available,
  }
  const device: DeviceTest = {
    running,
    result: tested,
    run: () => {
      setRunning(true)
      setTimeout(() => {
        setTested({ mic: true, turnConfigured: true, stun: true, relay: true })
        setRunning(false)
      }, 1400)
    },
  }
  const caller = [true, true, true, true, Boolean(tested), ack]
  const callee = [true, true, settler, available]
  const checklist: SetupChecklist = { caller, callee, callerDone: caller.every(Boolean), calleeDone: callee.every(Boolean), doneCount: caller.filter(Boolean).length }

  const facts = (action: string) => (
    <div className="mt-3 rounded-2xl bg-chip p-3 text-xs text-body">
      <p>{action}</p>
      <p className="mono mt-2 text-mute">Escrow 0x71c2...e9a1 on Arc Testnet (5042002)</p>
    </div>
  )

  const authStage: WebAuthStage | null = step === 'app' ? null : step
  let authView = null
  if (step === 'welcome')
    authView = (
      <WebWelcomeView
        busy={false}
        error={null}
        onGoogle={() => setStep('username')}
        onEmail={(e) => {
          setEmail(e)
          setResendIn(42)
          setStep('verify')
        }}
      />
    )
  if (step === 'verify')
    authView = (
      <WebVerifyView
        email={email}
        busy={false}
        error={null}
        resendIn={resendIn}
        onVerify={() => setStep('username')}
        onResend={() => setResendIn(42)}
        onBack={() => setStep('welcome')}
      />
    )
  if (step === 'username') {
    const ok = /^[a-z0-9_]{3,20}$/.test(username) && username !== 'lara'
    authView = (
      <WebUsernameView
        name={username}
        onName={setUsername}
        verdict={
          !username
            ? null
            : !/^[a-z0-9_]{3,20}$/.test(username)
              ? 'Use 3 to 20 lowercase letters, numbers or underscores.'
              : username === 'lara'
                ? 'That username is already taken.'
                : 'Available.'
        }
        verdictGood={ok}
        busy={false}
        error={null}
        canSubmit={ok}
        onSubmit={() => setStep('wallet')}
        onSignOut={() => setStep('welcome')}
      />
    )
  }
  if (step === 'wallet')
    authView = (
      <WebWalletSetupView
        choice={choice}
        onChoice={setChoice}
        privateKey={key}
        onPrivateKey={setKey}
        busy={false}
        error={null}
        existing={false}
        canContinue={choice === 'create' || /^(0x)?[0-9a-fA-F]{64}$/.test(key)}
        onContinue={() => setStep('done')}
        onUseExisting={() => setStep('done')}
        onBack={() => setStep('username')}
      />
    )
  if (step === 'done') authView = <WebDoneView handle={username || 'kingvilly'} addressShort="0x368b...60c4" faucetUrl="https://faucet.circle.com" onDone={() => setStep('app')} />

  const series = useMemo(() => SERIES, [])
  const rows = ROWS

  return (
    <MotionConfig reducedMotion="user">
      {authView && authStage && (
        <WebAuthShell stage={authStage}>
          <Slides id={step} order={ORDER[authStage]} className="flex flex-col" innerClassName="flex flex-col">
            {authView}
          </Slides>
        </WebAuthShell>
      )}
      {step === 'app' && (
        <Dashboard
          frame={{
            page,
            onPage: setPage,
            handle: username || 'kingvilly',
            alerts: ALERTS,
            onNewCall: () => {
              form.reset('')
              setDialogOpen(true)
            },
            onSearch: (q) => {
              setQuery(q)
              setFilter('all')
              setPage('calls')
            },
            onSignOut: () => setStep('welcome'),
          }}
          overview={{
            balance: 24.6,
            network: 'Arc Testnet',
            series,
            escrow: phase === 'in-call' ? budgetNum : 0,
            spentToday: 0.84,
            earnedToday: 0.51,
            callsToday: { spent: 3, earned: 2 },
            rows,
            contacts: [
              { name: '@lara', sub: 'last call today · 08:15', handle: 'lara' },
              { name: '@ada', sub: 'last call yesterday · 19:30', handle: 'ada' },
              { name: '@tobi', sub: 'last call 09 nov · 14:10', handle: 'tobi' },
            ],
            setup: checklist.callerDone ? null : { done: checklist.doneCount, total: caller.length },
            onPage: setPage,
            onCall: (h) => {
              form.reset(h)
              setDialogOpen(true)
            },
            onReclaim: () => undefined,
            reclaimBusy: false,
            faucetUrl: 'https://faucet.circle.com',
          }}
          calls={{
            rows,
            totals: { spent: 9.8, earned: 6.4, calls: 14, talkMinutes: 96.5 },
            query,
            onQuery: setQuery,
            filter,
            onFilter: setFilter,
            onCall: (h) => {
              form.reset(h)
              setDialogOpen(true)
            },
            onReclaim: () => undefined,
            reclaimBusy: false,
            reclaimNote: facts('Reclaim sends reclaim(sessionId) to the escrow contract and returns the unclaimed part of your budget to you.'),
          }}
          wallet={{
            addressShort: '0x368b...60c4',
            copied,
            onCopy: () => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            },
            balance: 24.6,
            network: 'Arc Testnet',
            escrow: phase === 'in-call' ? budgetNum : 0,
            inCall: phase === 'in-call',
            activity: [
              { id: 'a', title: 'Call with @lara', when: 'Today · 08:15', amount: '−0.27', tone: 'pay' },
              { id: 'b', title: 'Call from @ada', when: 'Yesterday · 19:42', amount: '+0.51', tone: 'earn' },
              { id: 'c', title: 'Call with @tobi', when: '09 Nov · 14:10', amount: '−0.10', tone: 'pay' },
            ],
            onAddFunds: () => window.open('https://faucet.circle.com', '_blank', 'noopener,noreferrer'),
            onReceive: () => undefined,
            onExport: () => undefined,
            wrongChain: false,
            switching: false,
            onSwitch: () => undefined,
          }}
          account={{ getPaid, device, checklist, renderFacts: facts, faucetUrl: 'https://faucet.circle.com' }}
          dialog={{
            open: dialogOpen && phase === 'idle',
            form,
            onClose: () => setDialogOpen(false),
            footer: facts('Your wallet will first ask you to approve exactly your budget in USDC, then to lock it in this escrow contract.'),
          }}
          dock={{
            call,
            onMute: () => setMuted((m) => !m),
            onHangup: () => setPhase('idle'),
            onAccept: () => {
              setHandle('ada')
              setSeconds(0)
              setPhase('in-call')
            },
            onDecline: () => setPhase('idle'),
          }}
        />
      )}
      <div className="fixed left-1/2 top-0.5 z-[60] -translate-x-1/2">
        <button type="button" onClick={() => setPicker((p) => !p)} className="mx-auto block h-6 rounded-full bg-ink/90 px-3 text-[11px] font-semibold text-white shadow-nav">
          Screens
        </button>
        {picker && (
          <div className="mt-2 w-52 rounded-card bg-white p-1.5 shadow-nav">
            {SCREENS.map((s) => (
              <button key={s.id} type="button" onClick={() => show(s.id)} className="block h-9 w-full rounded-xl px-3 text-left text-sm font-medium hover:bg-canvas">
                {s.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </MotionConfig>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
