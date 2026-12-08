import { useState } from 'react'
import { ArrowUpRight, AudioLines, Mic, Phone, PhoneOutgoing } from 'lucide-react'
import { dialTarget } from '@shared/nomino-id'
import type { WorkspaceProps, Quote } from './workspace-types'
import type { Run } from './CallPanel'
import { labelTarget, minuteRate } from './workspace-format'

export function DialForm({
  actions,
  run,
  initial,
  signedIn,
}: {
  actions: WorkspaceProps
  run: Run
  initial: string
  signedIn: boolean
}) {
  const [input, setInput] = useState(initial)
  const [error, setError] = useState('')
  const [review, setReview] = useState<{ target: string; quote?: Quote } | null>(null)
  const [working, setWorking] = useState(false)
  const verifiedCreatorRate =
    actions.creatorRate && initial === actions.initialTarget && input.trim() === initial
      ? actions.creatorRate
      : null

  async function submit() {
    const target = dialTarget(input)
    if (!target) {
      setError('Enter a valid Nomino ID or an @handle. Check the last character if you pasted an ID.')
      return
    }
    setError('')
    if (!signedIn) {
      if (!actions.onSignIn) {
        setError('Sign-in is unavailable in this local workspace.')
        return
      }
      try {
        sessionStorage.setItem('nomino:dial-draft', target)
      } catch {
        /* Some private windows disable storage. */
      }
      await run(actions.onSignIn)
      return
    }
    setWorking(true)
    try {
      if (review?.target === target) {
        await actions.onCall?.(target)
        setReview(null)
      } else {
        const quote = actions.onPrepareCall
          ? await actions.onPrepareCall(target)
          : verifiedCreatorRate
            ? { ratePerSecond: verifiedCreatorRate, isDefault: actions.rateIsDefault }
            : undefined
        setReview({ target, quote })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The call could not start. Try again.')
    } finally {
      setWorking(false)
    }
  }

  return (
    <section className="ws-box ws-dial">
      <div className="ws-section-icon">
        <PhoneOutgoing size={22} strokeWidth={1.7} />
      </div>
      <h2>{review ? 'Review your call' : 'Call someone'}</h2>
      <p className="ws-intro">
        {review
          ? 'Confirm the details before opening your microphone.'
          : 'Start a one-to-one voice conversation from your browser.'}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <label htmlFor="ws-target">Nomino ID or handle</label>
        <input
          id="ws-target"
          placeholder="XXXX-XXXX-XXXX or @handle"
          aria-describedby={error ? 'ws-dial-error' : undefined}
          aria-invalid={error ? true : undefined}
          maxLength={48}
          value={input}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          disabled={working}
          onChange={(e) => {
            setInput(e.target.value)
            setError('')
            setReview(null)
          }}
        />
        {(review?.quote || verifiedCreatorRate) && (
          <p className="ws-rate">
            {review?.quote?.free || (review?.quote?.ratePerSecond ?? verifiedCreatorRate) === '0'
              ? 'Free contact call'
              : ((review?.quote?.isDefault ?? actions.rateIsDefault) ? 'Default rate · ' : 'Call rate · ') +
                minuteRate((review?.quote?.ratePerSecond ?? verifiedCreatorRate)!)}
          </p>
        )}
        {review && !review.quote && !verifiedCreatorRate && (
          <p className="ws-rate">
            Only free contact calls can connect on this deployment. Request a call with{' '}
            {labelTarget(review.target)}.
          </p>
        )}
        {review && !review.quote && verifiedCreatorRate && (
          <p className="ws-detail">
            Paid calling is awaiting testnet verification. Only free contact calls can connect here.
          </p>
        )}
        {review && (
          <p className="ws-detail">
            <Mic size={15} />
            Your browser will ask to use your microphone for this call.
          </p>
        )}
        {error && (
          <p id="ws-dial-error" role="alert" className="ws-error">
            {error}
          </p>
        )}
        <div className="ws-actions">
          <button
            className="ws-primary"
            disabled={
              working ||
              Boolean(actions.call && actions.call.phase !== 'ended') ||
              (signedIn && !actions.onCall)
            }
          >
            <Phone size={16} />
            {working ? 'Please wait…' : review ? 'Request a call' : 'Review call'}
          </button>
          {review && (
            <button type="button" className="ws-light" onClick={() => setReview(null)}>
              Back
            </button>
          )}
        </div>
      </form>
      <div className="ws-dial-footer">
        <AudioLines size={16} />
        WebRTC audio<span aria-hidden="true">·</span>Arc Testnet
      </div>
    </section>
  )
}

export function HelpLink() {
  return (
    <a className="ws-aside-link" href="/">
      Design preview
      <ArrowUpRight size={15} />
    </a>
  )
}
