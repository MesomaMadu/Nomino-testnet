import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { BreathingAura, EASE, Reveal } from '@/ui/motion'
import { BG, GhostButton, GoogleButton, Icon, IconButton, LogoMark, OutlineButton, PrimaryButton, Screen } from '@/ui/kit'

/** Sign-in, email code, username and wallet set-up screens (pure views: all state comes in as props). */

export function WelcomeView({
  busy,
  error,
  onGoogle,
  onEmail,
  hint,
}: {
  busy: boolean
  error: string | null
  onGoogle: () => void
  onEmail: (email: string) => void
  hint?: ReactNode
}) {
  const [email, setEmail] = useState('')
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  return (
    <Screen bg="#ffffff">
      <div className="relative flex min-h-dvh flex-col overflow-hidden px-6 pb-7 pt-10">
        <BreathingAura variant="sky" />
        <div className="relative z-10 flex flex-col items-center pt-10 text-center">
          <motion.div
            initial={{ opacity: 0, scale: 0.82, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.65, ease: EASE }}
            className="flex flex-col items-center gap-3"
          >
            <div className="rounded-[18px] p-1 shadow-[0_14px_34px_-10px_rgba(29,35,48,0.28)]">
              <LogoMark size={52} breathing />
            </div>
            <span className="text-[24px] font-semibold tracking-[-0.03em] text-ink">Nomino</span>
          </motion.div>

          <h1 className="mt-9 text-[36px] font-semibold leading-[1.08] tracking-[-0.03em] text-ink">
            <Reveal delay={0.14}>Talk by the second.</Reveal>
            <Reveal delay={0.28}>
              <span className="text-[#5f6672]">Pay by the second.</span>
            </Reveal>
          </h1>
          <Reveal delay={0.4}>
            <p className="mt-3.5 max-w-[300px] text-[15px] leading-relaxed text-body">
              Encrypted voice calls billed per second in USDC, with saved contacts always free.
            </p>
          </Reveal>
        </div>

        <Reveal delay={0.5} className="relative z-10 mt-auto pt-10">
          <GoogleButton disabled={busy} onClick={onGoogle} />
          <div className="my-[18px] flex items-center gap-3 text-[13px] text-mute">
            <span className="h-px flex-1 bg-line" />
            or use email
            <span className="h-px flex-1 bg-line" />
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (emailOk && !busy) onEmail(email.trim())
            }}
          >
            <label htmlFor="email" className="mb-2 block text-[13px] font-medium text-body">
              Email address
            </label>
            <input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field"
            />
            <div className="mt-3">
              <OutlineButton disabled={!emailOk || busy} onClick={() => emailOk && onEmail(email.trim())}>
                {busy ? 'Please wait...' : 'Send me a code'}
              </OutlineButton>
            </div>
          </form>
          {error && (
            <p role="alert" className="mt-3 text-center text-sm text-bad">
              {error}
            </p>
          )}
          {hint}
          <p className="mt-4 text-center text-xs leading-normal text-mute">Testnet only. No real funds. By continuing you agree to the Terms and Privacy Policy.</p>
        </Reveal>
      </div>
    </Screen>
  )
}

const CODE_LENGTH = 6

export function VerifyView({
  email,
  busy,
  error,
  resendIn,
  onVerify,
  onResend,
  onBack,
}: {
  email: string
  busy: boolean
  error: string | null
  resendIn: number
  onVerify: (code: string) => void
  onResend: () => void
  onBack: () => void
}) {
  const [digits, setDigits] = useState<string[]>(Array(CODE_LENGTH).fill(''))
  const refs = useRef<(HTMLInputElement | null)[]>([])
  const code = digits.join('')

  useEffect(() => {
    refs.current[0]?.focus()
  }, [])

  function setAt(i: number, value: string) {
    const clean = value.replace(/\D/g, '')
    if (!clean) {
      setDigits((d) => d.map((x, k) => (k === i ? '' : x)))
      return
    }
    // Typing or pasting several digits fills the following boxes.
    setDigits((d) => {
      const next = [...d]
      clean
        .slice(0, CODE_LENGTH - i)
        .split('')
        .forEach((ch, k) => (next[i + k] = ch))
      return next
    })
    refs.current[Math.min(i + clean.length, CODE_LENGTH - 1)]?.focus()
  }

  const focusIndex = digits.findIndex((d) => !d)
  return (
    <Screen bg={BG.white}>
      <div className="flex min-h-dvh flex-col px-6 pb-7 pt-7">
        <div className="-ml-1">
          <IconButton label="Back" onClick={onBack} soft>
            <Icon name="back" />
          </IconButton>
        </div>
        <h1 className="mt-10 text-[32px] font-semibold tracking-[-0.02em]">Check your email</h1>
        <p className="mt-3 text-base leading-normal text-body">
          We sent a 6-digit code to <b className="break-all text-ink">{email}</b>. It expires in 10 minutes.
        </p>
        <motion.div
          key={error ?? 'ok'}
          className="mt-9 flex gap-2.5"
          role="group"
          aria-label="Verification code"
          animate={error ? { x: [0, -9, 9, -6, 6, 0] } : { x: 0 }}
          transition={{ duration: 0.4 }}
        >
          {digits.map((d, i) => (
            <motion.input
              key={i}
              animate={{ scale: d ? [1, 1.08, 1] : 1 }}
              transition={{ duration: 0.18 }}
              ref={(el) => {
                refs.current[i] = el
              }}
              aria-label={`Digit ${i + 1}`}
              inputMode="numeric"
              autoComplete={i === 0 ? 'one-time-code' : 'off'}
              value={d}
              onChange={(e) => setAt(i, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Backspace' && !d && i > 0) refs.current[i - 1]?.focus()
              }}
              className={`h-[60px] w-12 rounded-2xl text-center text-2xl font-semibold outline-none ${
                i === focusIndex ? 'border-2 border-[#3b82f6] bg-white' : d ? 'border-[1.5px] border-line bg-canvas' : 'border-[1.5px] border-line bg-white'
              }`}
            />
          ))}
        </motion.div>
        {error && (
          <p role="alert" className="mt-4 text-sm text-bad">
            {error}
          </p>
        )}
        <p className="mt-5 text-sm text-mute">
          {resendIn > 0 ? (
            <>Didn’t get it? Resend in 0:{String(resendIn).padStart(2, '0')}</>
          ) : (
            <>
              Didn’t get it?{' '}
              <button type="button" onClick={onResend} className="font-semibold text-brand">
                Resend code
              </button>
            </>
          )}
        </p>
        <div className="mt-auto pt-10">
          <PrimaryButton disabled={code.length < CODE_LENGTH || busy} onClick={() => onVerify(code)}>
            {busy ? 'Verifying...' : 'Verify and continue'}
          </PrimaryButton>
          <div className="mt-2">
            <GhostButton onClick={onBack}>Use a different email</GhostButton>
          </div>
        </div>
      </div>
    </Screen>
  )
}

/** Three thin bars at the top of the setup screens. */
function Progress({ filled }: { filled: number }) {
  return (
    <div className="flex flex-1 gap-1.5" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span key={i} className="relative h-1 flex-1 overflow-hidden rounded-sm bg-[#e5e7ee]">
          {i < filled && (
            <motion.span
              className="absolute inset-0 origin-left rounded-sm bg-ink"
              initial={{ scaleX: i === filled - 1 ? 0 : 1 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.6, delay: 0.25, ease: EASE }}
            />
          )}
        </span>
      ))}
    </div>
  )
}

export function UsernameView({
  name,
  onName,
  verdict,
  verdictGood,
  busy,
  error,
  canSubmit,
  onSubmit,
  onSignOut,
}: {
  name: string
  onName: (v: string) => void
  verdict: string | null
  verdictGood: boolean
  busy: boolean
  error: string | null
  canSubmit: boolean
  onSubmit: () => void
  onSignOut: () => void
}) {
  return (
    <Screen bg={BG.white}>
      <div className="flex min-h-dvh flex-col px-6 pb-7 pt-7">
        <div className="flex items-center gap-3">
          <Progress filled={1} />
        </div>
        <Reveal delay={0.05}>
          <h1 className="mt-8 text-[32px] font-semibold leading-[1.1] tracking-[-0.02em]">Choose your username</h1>
          <p className="mt-3 text-base leading-normal text-body">This is how people find and call you. It is yours alone and cannot be changed.</p>
        </Reveal>
        <form
          className="mt-7"
          onSubmit={(e) => {
            e.preventDefault()
            if (canSubmit) onSubmit()
          }}
        >
          <label htmlFor="username" className="mb-2 block text-[13px] font-medium text-body">
            Username
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute left-[18px] top-1/2 -translate-y-1/2 text-base text-mute">@</span>
            <input
              id="username"
              className="field !pl-9 !pr-11"
              placeholder="username"
              value={name}
              maxLength={20}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              onChange={(e) => onName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
            />
            <AnimatePresence>
              {verdictGood && name.length >= 3 && (
                <motion.span
                  key="ok"
                  initial={{ scale: 0, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 460, damping: 24 }}
                  className="pointer-events-none absolute right-3.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full bg-good text-white"
                >
                  <Icon name="check" size={14} />
                </motion.span>
              )}
            </AnimatePresence>
          </div>
          <AnimatePresence initial={false}>
            {verdict && (
              <motion.p
                key={verdict}
                className={`mt-2 text-[13px] ${verdictGood ? 'font-medium text-good' : 'text-mute'}`}
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
              >
                {verdict}
              </motion.p>
            )}
          </AnimatePresence>
          {error && (
            <p role="alert" className="mt-2 text-sm text-bad">
              {error}
            </p>
          )}
        </form>
        <div className="mt-auto pt-10">
          <PrimaryButton disabled={!canSubmit || busy} onClick={onSubmit}>
            {busy ? 'Saving...' : 'Choose this username'}
          </PrimaryButton>
          <div className="mt-2">
            <GhostButton onClick={onSignOut}>Sign out</GhostButton>
          </div>
        </div>
      </div>
    </Screen>
  )
}

export type WalletChoice = 'create' | 'import'

function ChoiceCard({
  selected,
  onSelect,
  icon,
  title,
  body,
  badge,
}: {
  selected: boolean
  onSelect: () => void
  icon: 'shield' | 'download'
  title: string
  body: string
  badge?: string
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={`block w-full rounded-[22px] p-[18px] text-left transition-colors duration-200 active:scale-[0.99] ${selected ? 'border-2 border-[#3b82f6] bg-[#f3f7ff]' : 'border-[1.5px] border-line bg-white'}`}
    >
      <div className="flex items-center justify-between">
        <span className={`grid h-11 w-11 place-items-center rounded-[14px] ${selected ? 'bg-gradient-to-br from-mint to-[#3b82f6] text-white' : 'bg-chip text-ink'}`}>
          <Icon name={icon} />
        </span>
        {badge && <span className="rounded-full bg-goodSoft px-2.5 py-1 text-xs font-semibold text-good">{badge}</span>}
      </div>
      <div className="mt-3.5 text-lg font-semibold">{title}</div>
      <div className="mt-1 text-sm leading-normal text-body">{body}</div>
    </button>
  )
}

export function WalletSetupView({
  choice,
  onChoice,
  privateKey,
  onPrivateKey,
  busy,
  error,
  existing,
  canContinue,
  onContinue,
  onUseExisting,
  onBack,
}: {
  choice: WalletChoice
  onChoice: (c: WalletChoice) => void
  privateKey: string
  onPrivateKey: (v: string) => void
  busy: boolean
  error: string | null
  existing: boolean
  canContinue: boolean
  onContinue: () => void
  onUseExisting: () => void
  onBack: () => void
}) {
  return (
    <Screen bg={BG.white}>
      <div className="flex min-h-dvh flex-col px-6 pb-7 pt-7">
        <div className="-mx-1 flex items-center gap-3">
          <IconButton label="Sign out" onClick={onBack} soft>
            <Icon name="back" />
          </IconButton>
          <Progress filled={2} />
        </div>
        <Reveal delay={0.05}>
          <h1 className="mt-8 text-[32px] font-semibold leading-[1.1] tracking-[-0.02em]">Set up your wallet</h1>
          <p className="mt-3 text-base leading-normal text-body">Your wallet holds the USDC you use for calls. Works on Arc Testnet and any EVM network.</p>
        </Reveal>

        <Reveal delay={0.15} className="mt-7 flex flex-col gap-3.5">
          <div className="flex flex-col gap-3.5" role="radiogroup" aria-label="Wallet type">
            {existing && (
              <button type="button" onClick={onUseExisting} disabled={busy} className="rounded-[22px] border-[1.5px] border-line bg-white p-[18px] text-left disabled:opacity-45">
                <div className="text-lg font-semibold">Use my existing wallet</div>
                <div className="mt-1 text-sm leading-normal text-body">A wallet is already linked to your login. Use it as it is.</div>
              </button>
            )}
            <ChoiceCard
              selected={choice === 'create'}
              onSelect={() => onChoice('create')}
              icon="shield"
              title="Create a new wallet"
              body="Made for you in seconds. No seed phrase to write down, and you can export the key any time."
              badge="Recommended"
            />
            <ChoiceCard
              selected={choice === 'import'}
              onSelect={() => onChoice('import')}
              icon="download"
              title="Import a wallet"
              body="Use an EVM wallet you already own, with its private key."
            />
          </div>
        </Reveal>

        <AnimatePresence mode="wait" initial={false}>
          {choice === 'import' ? (
            <motion.div key="import" className="mt-4" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              <p className="text-[13px] leading-normal text-bad">
                Never share a private key you use for large amounts. The key goes straight to Privy from this page, is never sent to our server, and is cleared when you finish.
              </p>
              <input
                className="field mono mt-3 !text-sm"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="0x... private key"
                value={privateKey}
                onChange={(e) => onPrivateKey(e.target.value.trim())}
                aria-label="Private key"
              />
            </motion.div>
          ) : (
            <motion.p
              key="create"
              className="mt-[18px] text-[13px] leading-normal text-mute"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              Only import on a device you trust. You can add or switch wallets later.
            </motion.p>
          )}
        </AnimatePresence>
        {error && (
          <p role="alert" className="mt-3 text-sm text-bad">
            {error}
          </p>
        )}
        <div className="mt-auto pt-8">
          <PrimaryButton disabled={!canContinue || busy} onClick={onContinue}>
            {busy ? (choice === 'create' ? 'Creating...' : 'Importing...') : 'Continue'}
          </PrimaryButton>
        </div>
      </div>
    </Screen>
  )
}
