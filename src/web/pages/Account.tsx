import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { Check, ChevronDown, Circle, CircleAlert, CircleCheck, ExternalLink, Mic } from 'lucide-react'
import type { DeviceTest } from '@/hooks/useDeviceTest'
import type { GetPaid } from '@/hooks/useGetPaid'
import type { SetupChecklist } from '@/hooks/useSetupChecklist'
import { EASE } from '@/ui/motion'

/** Account: the settings the app keeps on its Home screen (get paid, test your setup, get ready), laid out for the web. */

export interface AccountPageProps {
  getPaid: GetPaid
  device: DeviceTest
  checklist: SetupChecklist
  /** Renders the "this wallet prompt talks to this contract" box (it needs live data, so the container supplies it). */
  renderFacts: (action: string) => ReactNode
  faucetUrl: string
}

const rise = (i: number) => ({ initial: { opacity: 0, y: 20 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, delay: 0.05 + i * 0.09, ease: EASE } })

export function Card({ title, subtitle, children, icon }: { title: string; subtitle?: string; children: ReactNode; icon?: ReactNode }) {
  return (
    <section className="rounded-[24px] bg-canvas p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
      <div className="flex items-center gap-2.5">
        {icon}
        <h2 className="text-[19px] font-bold tracking-[-0.02em]">{title}</h2>
      </div>
      {subtitle && <p className="mt-1 text-[14px] leading-snug text-mute">{subtitle}</p>}
      <div className="mt-5">{children}</div>
    </section>
  )
}

function StepBadge({ n, done }: { n: number; done: boolean }) {
  return (
    <span
      className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-bold transition-colors duration-300 ${done ? 'bg-good text-white' : 'bg-white text-body shadow-[inset_0_0_0_1.5px_#d5d8e0]'}`}
    >
      {done ? (
        <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 14 }}>
          <Check size={16} strokeWidth={3} />
        </motion.span>
      ) : (
        n
      )}
    </span>
  )
}

export function Ring({ done, total }: { done: number; total: number }) {
  const r = 34
  const c = 2 * Math.PI * r
  return (
    <div className="relative grid h-[88px] w-[88px] place-items-center" role="img" aria-label={`${done} of ${total} steps done`}>
      <svg width="88" height="88" viewBox="0 0 88 88" className="-rotate-90">
        <circle cx="44" cy="44" r={r} fill="none" stroke="#e1e6f0" strokeWidth="8" />
        <motion.circle
          cx="44"
          cy="44"
          r={r}
          fill="none"
          stroke="url(#ring)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - done / total) }}
          transition={{ duration: 1.1, ease: EASE, delay: 0.2 }}
        />
        <defs>
          <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#3fd6a6" />
            <stop offset="100%" stopColor="#3b82f6" />
          </linearGradient>
        </defs>
      </svg>
      <span className="absolute text-[17px] font-bold tabular-nums">
        {done}/{total}
      </span>
    </div>
  )
}

export function Check1({ done, children }: { done: boolean; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3 py-2.5 text-[14px]">
      <span className={`mt-0.5 shrink-0 ${done ? 'text-good' : 'text-[#b4bbc9]'}`}>{done ? <CircleCheck size={18} /> : <Circle size={18} />}</span>
      <span className={done ? 'text-mute' : ''}>{children}</span>
    </li>
  )
}

export function DeviceLine({ ok, good, bad }: { ok: boolean; good: string; bad: string }) {
  return (
    <motion.li initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} className="flex items-start gap-2.5 text-[14px]">
      {ok ? <CircleCheck size={18} className="mt-0.5 shrink-0 text-good" /> : <CircleAlert size={18} className="mt-0.5 shrink-0 text-bad" />}
      <span>{ok ? good : bad}</span>
    </motion.li>
  )
}

export function AccountPage({ getPaid: g, device: d, checklist: c, renderFacts, faucetUrl }: AccountPageProps) {
  const total = c.caller.length
  const input =
    'h-12 w-full rounded-2xl border-[1.5px] border-line bg-white px-4 text-[14px] outline-none transition focus:border-[#3b82f6] focus:shadow-[0_0_0_3px_rgba(59,130,246,0.2)]'
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <motion.div {...rise(0)} className="xl:row-span-2">
        <Card title="Get paid for calls" subtitle="Set up once to receive calls and earn USDC per second.">
          <ol className="flex flex-col gap-7">
            <li className="flex gap-4">
              <StepBadge n={1} done={g.saved && g.rateOk} />
              <div className="min-w-0 flex-1">
                <h3 className="text-[15px] font-bold">Set your rate</h3>
                <p className="mt-0.5 text-[13px] text-mute">People call you as @{g.handle}.</p>
                <input
                  className={`${input} mono mt-3`}
                  inputMode="numeric"
                  placeholder="rate per second in units (1,000,000 units = 1 USDC)"
                  value={g.rate}
                  onChange={(e) => g.setRate(e.target.value.trim())}
                  aria-label="Rate per second in units"
                />
                {g.perSecondText && (
                  <p className="mt-2 text-[13px] text-mute">
                    That is {g.perSecondText} USDC per second, or <b className="text-ink">{g.perMinuteText}</b> USDC per minute.
                  </p>
                )}
                <button
                  type="button"
                  disabled={!g.rateOk || g.saved || g.busy !== null}
                  onClick={g.save}
                  className="mt-3 h-11 rounded-full bg-ink px-6 text-[14px] font-semibold text-white transition active:scale-[0.97] disabled:opacity-45"
                >
                  {g.saved ? 'Saved' : g.busy === 'save' ? 'Saving...' : 'Save rate'}
                </button>
              </div>
            </li>
            <li className="flex gap-4">
              <StepBadge n={2} done={g.settlerReady} />
              <div className="min-w-0 flex-1">
                <h3 className="text-[15px] font-bold">Register the settler</h3>
                <details className="group mt-1">
                  <summary className="flex cursor-pointer list-none items-center gap-1 text-[13px] font-medium text-brand">
                    What does this do? <ChevronDown size={14} className="transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="mt-2 text-[13px] leading-relaxed text-mute">
                    One transaction that lets the platform’s settler wallet finish your calls: it submits your final payment claim and closes the session so the caller’s unused
                    budget goes back. Claims always pay you. The risk: if the settler’s key were ever stolen, it could close a session early, and you would lose any amount you had
                    not yet claimed from that call. It can never send your money anywhere else.
                  </p>
                </details>
                {g.settlerAddress && <p className="mono mt-2 break-all text-[12px] text-mute">Settler wallet {g.settlerAddress}</p>}
                {renderFacts('Your wallet will ask you to send setSettler to the escrow contract with the settler address above.')}
                {g.settlerReady ? (
                  <p className="mt-3 inline-flex items-center gap-1.5 text-[14px] font-semibold text-good">
                    <Check size={16} /> Registered
                  </p>
                ) : (
                  <button
                    type="button"
                    disabled={!g.deployed || g.busy !== null}
                    onClick={g.registerSettler}
                    className="mt-3 h-11 rounded-full bg-ink px-6 text-[14px] font-semibold text-white transition active:scale-[0.97] disabled:opacity-45"
                  >
                    {g.busy === 'settler' ? 'Confirm in wallet...' : g.deployed ? 'Register settler' : 'Available once the escrow is deployed'}
                  </button>
                )}
              </div>
            </li>
            <li className="flex gap-4">
              <StepBadge n={3} done={g.available} />
              <div className="flex min-w-0 flex-1 items-center justify-between gap-4">
                <div>
                  <h3 className="text-[15px] font-bold">Take calls</h3>
                  <p className="mt-0.5 text-[13px] text-mute">{g.canToggle ? 'Switch on when you’re ready to be called.' : 'Needs a rate and the settler first.'}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={g.available}
                  aria-label="Take calls"
                  disabled={g.busy !== null || !g.canToggle}
                  onClick={() => g.toggle(!g.available)}
                  className={`relative h-8 w-14 shrink-0 rounded-full transition-colors duration-300 disabled:opacity-45 ${g.available ? 'bg-good' : 'bg-[#cfd5e2]'}`}
                >
                  <motion.span
                    className="absolute left-1 top-1 h-6 w-6 rounded-full bg-white shadow"
                    animate={{ x: g.available ? 24 : 0 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                  />
                </button>
              </div>
            </li>
          </ol>
        </Card>
      </motion.div>

      <motion.div {...rise(1)}>
        <Card
          title="Get ready"
          subtitle={c.callerDone ? (c.calleeDone ? 'Everything is set up.' : 'Calling is ready. Taking calls is not set up yet.') : 'A few things to do before your first call.'}
        >
          <div className="flex items-center gap-5">
            <Ring done={c.doneCount} total={total} />
            <div className="text-[13px] leading-snug text-mute">{c.doneCount === total ? 'You can make calls.' : `${total - c.doneCount} to go before you can call.`}</div>
          </div>
          <p className="mt-5 text-[12px] font-semibold uppercase tracking-[0.08em] text-mute">To call someone</p>
          <ul className="divide-y divide-hair">
            <Check1 done={c.caller[0]}>Open the site over HTTPS (needed for the microphone).</Check1>
            <Check1 done={c.caller[1]}>Create or import your wallet (it is set to Arc Testnet).</Check1>
            <Check1 done={c.caller[2]}>Sign in and choose a username.</Check1>
            <Check1 done={c.caller[3]}>
              Get testnet USDC from{' '}
              <a className="inline-flex items-center gap-1 font-medium text-brand underline-offset-2 hover:underline" href={faucetUrl} target="_blank" rel="noopener noreferrer">
                faucet.circle.com <ExternalLink size={12} />
              </a>{' '}
              (choose Arc Testnet).
            </Check1>
            <Check1 done={c.caller[4]}>Run the microphone and relay check.</Check1>
            <Check1 done={c.caller[5]}>Read the billing note and tick the box on the new-call screen.</Check1>
          </ul>
          <p className="mt-4 text-[12px] font-semibold uppercase tracking-[0.08em] text-mute">To take calls</p>
          <ul className="divide-y divide-hair">
            <Check1 done={c.callee[0]}>The first four steps above.</Check1>
            <Check1 done={c.callee[1]}>Set a rate per second.</Check1>
            <Check1 done={c.callee[2]}>Register the settler.</Check1>
            <Check1 done={c.callee[3]}>Switch availability on.</Check1>
          </ul>
        </Card>
      </motion.div>

      <motion.div {...rise(2)}>
        <Card title="Test your setup" subtitle="Check your microphone and whether your network can reach the call servers." icon={<Mic size={20} />}>
          <button
            type="button"
            disabled={d.running}
            onClick={d.run}
            className="h-11 rounded-full bg-ink px-6 text-[14px] font-semibold text-white transition active:scale-[0.97] disabled:opacity-60"
          >
            {d.running ? 'Testing...' : 'Run test'}
          </button>
          {d.result && (
            <ul className="mt-5 flex flex-col gap-3">
              <DeviceLine ok={d.result.mic} good="Microphone works." bad="Microphone access was blocked. Allow it in your browser settings." />
              <DeviceLine ok={d.result.stun} good="Your network can find a route to the other person." bad="No public route was found. Calls may fail on this network." />
              {d.result.turnConfigured ? (
                <DeviceLine ok={d.result.relay} good="The relay server is reachable." bad="The relay server could not be reached." />
              ) : (
                <li>Relay access is checked during a call.</li>
              )}
            </ul>
          )}
        </Card>
      </motion.div>
    </div>
  )
}
