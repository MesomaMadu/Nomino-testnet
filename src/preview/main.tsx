import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import { SheetPresence, Slides } from '@/ui/motion'
import '../index.css'
import { UsernameView, VerifyView, WalletSetupView, WelcomeView, type WalletChoice } from '@/ui/auth-screens'
import { ActiveCallView, CallsView, HomeView, StartCallView, WalletView, type CallFilter, type CallRowView } from '@/ui/app-screens'
import { BottomNav, type Tab } from '@/ui/kit'

/** Interactive preview of the Nomino screens with sample data. The real app feeds the same views from live hooks. */

type Step = 'welcome' | 'verify' | 'username' | 'wallet-setup' | 'app'
type CallPhase = 'idle' | 'preparing' | 'in-call' | 'incoming'

const PEOPLE: Record<string, { rate: number; available: boolean }> = {
  lara: { rate: 0.0042, available: true },
  ada: { rate: 0.003, available: true },
  tobi: { rate: 0.003, available: false },
}

const CALLS: CallRowView[] = [
  {
    id: '1',
    name: 'Lara Larsson',
    when: 'Today · 08:15',
    kind: 'outgoing',
    detail: 'Outgoing · 06:42',
    amount: '0.27 USDC',
    tone: 'pay',
    unsettled: false,
    canReclaim: false,
    explorerUrl: null,
  },
  {
    id: '2',
    name: 'Ada Kimani',
    when: 'Yesterday · 19:30',
    kind: 'incoming',
    detail: 'Incoming · 12:05',
    amount: '+0.51 USDC',
    tone: 'earn',
    unsettled: false,
    canReclaim: false,
    explorerUrl: null,
  },
  {
    id: '3',
    name: 'Tobi Okafor',
    when: '09 Nov · 14:10',
    kind: 'outgoing',
    detail: 'Outgoing · 03:18 · locked',
    amount: '0.10 USDC',
    tone: 'pay',
    unsettled: true,
    canReclaim: true,
    explorerUrl: null,
  },
  {
    id: '4',
    name: 'Mia Chen',
    when: '08 Nov · 11:02',
    kind: 'missed',
    detail: 'Missed',
    amount: 'No charge',
    tone: 'none',
    unsettled: false,
    canReclaim: false,
    explorerUrl: null,
  },
]

const SCREENS: { id: string; label: string }[] = [
  { id: 'welcome', label: '1 Welcome' },
  { id: 'verify', label: '2 Check your email' },
  { id: 'username', label: '3 Username' },
  { id: 'wallet-setup', label: '4 Wallet setup' },
  { id: 'home', label: '5 Home' },
  { id: 'calls', label: '6 Calls' },
  { id: 'wallet', label: '7 Wallet' },
  { id: 'new-call', label: '8 New call' },
  { id: 'in-call', label: '9 In call' },
  { id: 'incoming', label: '10 Incoming call' },
]

const AUTH_ORDER: Record<Step, number> = { welcome: 0, verify: 1, username: 2, 'wallet-setup': 3, app: 4 }
const TAB_ORDER: Record<Tab, number> = { home: 0, calls: 1, wallet: 2 }

function App() {
  const [step, setStep] = useState<Step>('welcome')
  const [tab, setTab] = useState<Tab>('home')
  const [email, setEmail] = useState('you@example.com')
  const [resendIn, setResendIn] = useState(42)
  const [username, setUsername] = useState('')
  const [choice, setChoice] = useState<WalletChoice>('create')
  const [key, setKey] = useState('')
  const [filter, setFilter] = useState<CallFilter>('all')
  const [query, setQuery] = useState('')
  const [copied, setCopied] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [phase, setPhase] = useState<CallPhase>('idle')
  const [minimized, setMinimized] = useState(false)
  const [seconds, setSeconds] = useState(134)
  const [handle, setHandle] = useState('lara')
  const [budget, setBudget] = useState('10')
  const [ack, setAck] = useState(true)
  const [relay, setRelay] = useState(false)
  const [muted, setMuted] = useState(false)
  const [menu, setMenu] = useState(false)
  const [picker, setPicker] = useState(false)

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

  function changeTab(next: Tab) {
    window.scrollTo({ top: 0 })
    setTab(next)
  }

  function show(id: string) {
    setPicker(false)
    setSheet(false)
    setMinimized(false)
    setPhase('idle')
    if (['welcome', 'verify', 'username', 'wallet-setup'].includes(id)) setStep(id as Step)
    else {
      setStep('app')
      if (id === 'home' || id === 'calls' || id === 'wallet') setTab(id)
      if (id === 'new-call') setSheet(true)
      if (id === 'in-call') {
        setHandle('lara')
        setSeconds(134)
        setPhase('in-call')
      }
      if (id === 'incoming') setPhase('incoming')
    }
  }

  const person = PEOPLE[handle]
  const rate = person?.rate ?? 0
  const budgetNum = Number(budget) || 0
  const budgetOk = budgetNum >= 1 && budgetNum <= 50
  const lasts = rate > 0 && budgetOk ? `${Math.floor(budgetNum / rate / 60)} min` : null
  const inCall = phase !== 'idle'
  const showCall = inCall && !minimized
  const fmt = (n: number) => n.toFixed(4)
  const clock = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
  const owed = rate * seconds

  let authView = null
  if (step === 'welcome') {
    authView = (
      <WelcomeView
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
  } else if (step === 'verify') {
    authView = (
      <VerifyView
        email={email}
        busy={false}
        error={null}
        resendIn={resendIn}
        onVerify={() => setStep('username')}
        onResend={() => setResendIn(42)}
        onBack={() => setStep('welcome')}
      />
    )
  } else if (step === 'username') {
    const ok = /^[a-z0-9_]{3,20}$/.test(username)
    authView = (
      <UsernameView
        name={username}
        onName={setUsername}
        verdict={!username ? null : !ok ? 'Use 3 to 20 lowercase letters, numbers or underscores.' : username === 'lara' ? 'That username is already taken.' : 'Available.'}
        verdictGood={ok && username !== 'lara'}
        busy={false}
        error={null}
        canSubmit={ok && username !== 'lara'}
        onSubmit={() => setStep('wallet-setup')}
        onSignOut={() => setStep('welcome')}
      />
    )
  } else if (step === 'wallet-setup') {
    authView = (
      <WalletSetupView
        choice={choice}
        onChoice={setChoice}
        privateKey={key}
        onPrivateKey={setKey}
        busy={false}
        error={null}
        existing={false}
        canContinue={choice === 'create' || /^(0x)?[0-9a-fA-F]{64}$/.test(key)}
        onContinue={() => setStep('app')}
        onUseExisting={() => setStep('app')}
        onBack={() => setStep('username')}
      />
    )
  }
  let callView = null
  if (showCall || (sheet && !inCall)) {
    if (inCall) {
      const live = phase === 'in-call'
      callView = (
        <ActiveCallView
          phase={phase === 'incoming' ? 'incoming' : phase}
          phaseLabel={phase === 'preparing' ? 'Getting ready' : phase === 'incoming' ? 'Incoming call' : 'In call'}
          peer={phase === 'incoming' ? 'Ada Kimani' : `@${handle}`}
          step={phase === 'preparing' ? 'Locking your budget in escrow…' : phase === 'incoming' ? 'You earn 0.1800 USDC per minute' : null}
          clock={clock}
          showClock={live}
          connection={live ? { label: 'Audio connected', tone: 'good' } : null}
          meters={
            live
              ? [
                  { label: 'Rate / min', value: fmt(rate * 60) },
                  { label: 'Owed so far', value: fmt(owed) },
                  { label: 'Budget left', value: fmt(Math.max(0, budgetNum - owed)) },
                ]
              : []
          }
          status={live ? { text: 'Payments are up to date.', alert: false } : null}
          notice={null}
          muted={muted}
          onMute={() => setMuted((m) => !m)}
          onHangup={() => {
            setPhase('idle')
            setSheet(false)
          }}
          onAccept={() => {
            setHandle('ada')
            setSeconds(0)
            setPhase('in-call')
          }}
          onDecline={() => setPhase('idle')}
          onMinimize={() => setMinimized(true)}
        />
      )
    } else {
      callView = (
        <StartCallView
          handle={handle}
          onHandle={setHandle}
          target={
            person
              ? {
                  name: `@${handle}`,
                  sub: person.available ? 'Taking calls' : 'Not taking calls',
                  available: person.available,
                  rate: rate.toFixed(4),
                  perMinute: (rate * 60).toFixed(4),
                }
              : null
          }
          budget={budget}
          onBudget={setBudget}
          budgetError={budget && !budgetOk ? 'Budget must be between 1 and 50 USDC for this person.' : null}
          chips={['5', '10', '20']}
          lasts={lasts}
          blockSeconds={5}
          ringSeconds={30}
          relayOnly={relay}
          onRelayOnly={setRelay}
          ack={ack}
          onAck={setAck}
          secure
          escrowReady
          canStart={Boolean(person?.available) && budgetOk && ack}
          onStart={() => {
            setSheet(false)
            setPhase('preparing')
          }}
          onClose={() => setSheet(false)}
        />
      )
    }
  }
  let tabView = null
  if (step === 'app') {
    tabView = (
      <>
        {tab === 'home' && (
          <HomeView
            dateLabel="Wednesday, 11 Nov"
            greeting="Good morning"
            handle={`@${username || 'kingvilly'}`}
            live={inCall ? { peer: `@${handle}`, time: clock, onOpen: () => setMinimized(false) } : null}
            escrow={inCall ? budgetNum.toFixed(2) : '0.00'}
            spent="0.84"
            spentNote="3 calls"
            recent={[
              {
                name: 'Lara Larsson',
                sub: 'Last call today · 08:15',
                onCall: () => {
                  setHandle('lara')
                  setSheet(true)
                },
              },
              {
                name: 'Ada Kimani',
                sub: 'Last call yesterday · 19:30',
                onCall: () => {
                  setHandle('ada')
                  setSheet(true)
                },
              },
              {
                name: 'Tobi Okafor',
                sub: 'Last call 09 nov · 14:10',
                onCall: () => {
                  setHandle('tobi')
                  setSheet(true)
                },
              },
            ]}
            onMenu={() => setMenu((m) => !m)}
            menu={
              menu && (
                <>
                  <button type="button" aria-label="Close menu" className="fixed inset-0 z-20 cursor-default" onClick={() => setMenu(false)} />
                  <div className="absolute left-5 top-[76px] z-30 w-56 rounded-card bg-white p-2 shadow-nav">
                    <button
                      type="button"
                      className="block h-11 w-full rounded-xl px-3 text-left text-[15px] font-medium text-bad hover:bg-canvas"
                      onClick={() => {
                        setMenu(false)
                        setStep('welcome')
                      }}
                    >
                      Sign out
                    </button>
                  </div>
                </>
              )
            }
          />
        )}
        {tab === 'calls' && (
          <CallsView
            rows={CALLS.filter((r) => (filter === 'all' || r.kind === filter) && r.name.toLowerCase().includes(query.trim().toLowerCase()))}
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
            addressShort="0x368b…60c4"
            copied={copied}
            onCopy={() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            }}
            balance="24.60"
            network="Arc Testnet"
            escrow={inCall ? budgetNum.toFixed(2) : '0.00'}
            inCall={inCall}
            activity={[
              { id: 'a', title: 'Call with Lara Larsson', when: 'Today · 08:15', amount: '−0.27', tone: 'pay' },
              { id: 'b', title: 'Call from Ada Kimani', when: 'Yesterday · 19:42', amount: '+0.51', tone: 'earn' },
              { id: 'c', title: 'Call with Tobi Okafor', when: '09 Nov · 14:10', amount: '−0.10', tone: 'pay' },
            ]}
            onAddFunds={() => window.open('https://faucet.circle.com', '_blank', 'noopener,noreferrer')}
            onReceive={() => undefined}
            onExport={() => undefined}
            wrongChain={false}
            switching={false}
            onSwitch={() => undefined}
          />
        )}
      </>
    )
  }
  return (
    <MotionConfig reducedMotion="user">
      {authView && (
        <Slides id={step} order={AUTH_ORDER[step]}>
          {authView}
        </Slides>
      )}
      {step === 'app' && (
        <>
          <Slides id={tab} order={TAB_ORDER[tab]}>
            {tabView}
          </Slides>
          <BottomNav tab={tab} onTab={changeTab} onNewCall={() => (inCall ? setMinimized(false) : setSheet(true))} />
        </>
      )}
      <SheetPresence show={step === 'app' && Boolean(callView)} id="sheet">
        {callView}
      </SheetPresence>
      <div className="fixed left-1/2 top-0.5 z-50 -translate-x-1/2">
        <button type="button" onClick={() => setPicker((p) => !p)} className="mx-auto block h-6 rounded-full bg-ink/90 px-3 text-[11px] font-semibold text-white shadow-nav">
          Screens
        </button>
        {picker && (
          <div className="mt-2 w-52 rounded-card bg-white p-1.5 shadow-nav">
            {SCREENS.map((s) => (
              <button key={s.id} type="button" onClick={() => show(s.id)} className="block h-10 w-full rounded-xl px-3 text-left text-sm font-medium hover:bg-canvas">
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
