import { useState } from 'react'
import { Check, Circle, ExternalLink } from 'lucide-react'
import { useMe } from '@/lib/api'
import { useFlag } from '@/lib/flags'
import { useUsdcBalance } from '@/components/WalletCard'

interface Props {
  /** The wallet is created and linked to the account. */
  connected: boolean
  onArcTestnet: boolean
  signedIn: boolean
}

function Step({ done, children }: { done: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3 py-2 text-sm">
      <span className={`mt-0.5 shrink-0 ${done ? 'text-[var(--success)]' : 'text-[var(--subtle)]'}`}>
        {done ? <Check size={16} /> : <Circle size={16} />}
      </span>
      <span className={done ? 'text-[var(--muted)]' : ''}>{children}</span>
    </li>
  )
}

/**
 * Spec 10.2 and 10.3: the caller's six steps and the callee's four, with live progress.
 * It folds away once the caller steps are done, and stays one tap from reopening.
 */
export function OnboardingCard({ connected, onArcTestnet, signedIn }: Props) {
  const { data: me } = useMe(signedIn)
  const { data: balance } = useUsdcBalance()
  const mic = useFlag('micTest')
  const ack = useFlag('billingAck')
  const [open, setOpen] = useState(false)

  const caller = [
    window.isSecureContext,
    connected && onArcTestnet,
    signedIn,
    balance !== undefined && balance > 0n,
    mic,
    ack,
  ]
  const callerDone = caller.every(Boolean)
  const user = me?.user
  const callee = [
    caller.slice(0, 4).every(Boolean),
    Boolean(user?.handle && user.ratePerSecond),
    me?.settlerReady === true,
    user?.available === true,
  ]
  const calleeDone = callee.every(Boolean)
  const doneCount = caller.filter(Boolean).length

  if (callerDone && !open) {
    return (
      <button className="px-1 text-left text-sm text-[var(--muted)] underline" onClick={() => setOpen(true)}>
        Setup complete{calleeDone ? '' : ' (taking calls is not set up yet)'}. Show the checklist
      </button>
    )
  }

  return (
    <section className="card p-6">
      <div className="flex items-center justify-between">
        <h2 className="display text-xl font-semibold">Get ready</h2>
        <span className="text-xs text-[var(--muted)]">
          {doneCount} of {caller.length}
        </span>
      </div>

      <p className="mt-3 text-xs font-semibold uppercase tracking-[0.08em] text-[var(--subtle)]">To call someone</p>
      <ul className="divide-y divide-[var(--border)]">
        <Step done={caller[0]}>Open the site over HTTPS (needed for the microphone).</Step>
        <Step done={caller[1]}>Create or import your wallet (it is set to Arc Testnet).</Step>
        <Step done={caller[2]}>Sign in (Google or email) and choose a username.</Step>
        <Step done={caller[3]}>
          Get testnet USDC from{' '}
          <a className="inline-flex items-center gap-1 underline" href="https://faucet.circle.com" target="_blank" rel="noopener noreferrer">
            faucet.circle.com <ExternalLink size={12} />
          </a>{' '}
          (choose Arc Testnet). Gas is USDC too.
        </Step>
        <Step done={caller[4]}>Run the microphone and relay check below.</Step>
        <Step done={caller[5]}>Read the billing note and tick the box in the call card.</Step>
      </ul>

      <p className="mt-4 text-xs font-semibold uppercase tracking-[0.08em] text-[var(--subtle)]">To take calls</p>
      <ul className="divide-y divide-[var(--border)]">
        <Step done={callee[0]}>The first four steps above.</Step>
        <Step done={callee[1]}>Set a rate per second (your username is already chosen).</Step>
        <Step done={callee[2]}>Register the settler with one transaction.</Step>
        <Step done={callee[3]}>Switch availability on.</Step>
      </ul>
      {callerDone && (
        <button className="mt-3 text-sm underline" onClick={() => setOpen(false)}>
          Hide the checklist
        </button>
      )}
    </section>
  )
}
