import { AnimatePresence, motion } from 'framer-motion'
import { PrivyStuckHint } from '@/components/PrivyStuckHint'
import { useEmailStep, useUsernameStep, useWalletStep } from '@/hooks/useOnboardingSteps'
import { UsernameView, VerifyView, WelcomeView } from '@/ui/auth-screens'
import { BG, Icon, IconButton, PrimaryButton, Screen } from '@/ui/kit'
import { EASE, Reveal, Slides } from '@/ui/motion'
import type { OnboardingAuth } from '@/web/WebOnboarding'

type Stage = 'welcome' | 'verify' | 'username' | 'wallet'
const ORDER: Record<Stage, number> = { welcome: 0, verify: 1, username: 2, wallet: 3 }

export function MobileOnboarding({ auth, onWalletLinked }: { auth: OnboardingAuth; onWalletLinked: () => void }) {
  const emailStep = useEmailStep(auth)
  const waiting = auth.status === 'loading' || auth.status === 'signing'
  const stage: Stage = !auth.signedIn
    ? emailStep.email
      ? 'verify'
      : 'welcome'
    : auth.needs === 'username'
      ? 'username'
      : 'wallet'

  return (
    <Slides id={stage} order={ORDER[stage]}>
      {stage === 'welcome' && (
        <WelcomeView
          busy={auth.emailBusy || waiting}
          error={auth.error}
          onGoogle={auth.signInWithGoogle}
          onEmail={(address) => void emailStep.send(address)}
          hint={
            <div className="mt-3 text-center">
              {auth.retry && (
                <button type="button" className="text-sm font-semibold text-brand" onClick={auth.retry}>
                  Retry sign-in
                </button>
              )}
              <PrivyStuckHint loading={auth.status === 'loading'} />
            </div>
          }
        />
      )}
      {stage === 'verify' && emailStep.email && (
        <VerifyView
          email={emailStep.email}
          busy={auth.emailBusy || waiting}
          error={auth.error}
          resendIn={emailStep.resendIn}
          onVerify={(code) => void auth.verifyEmailCode(code)}
          onResend={() => void emailStep.send(emailStep.email!)}
          onBack={emailStep.back}
        />
      )}
      {stage === 'username' && <MobileUsernameStep auth={auth} />}
      {stage === 'wallet' && <MobileWalletStep auth={auth} onLinked={onWalletLinked} />}
    </Slides>
  )
}

function MobileUsernameStep({ auth }: { auth: OnboardingAuth }) {
  const u = useUsernameStep()
  return (
    <UsernameView
      name={u.name}
      onName={u.setName}
      verdict={u.verdict}
      verdictGood={u.available}
      busy={u.busy}
      error={u.error}
      canSubmit={u.available}
      onSubmit={() => void u.claim()}
      onSignOut={() => void auth.signOut()}
    />
  )
}

function MobileWalletStep({ auth, onLinked }: { auth: OnboardingAuth; onLinked: () => void }) {
  const {
    choice,
    setChoice,
    keyInput,
    clearKey,
    validateKey,
    busy,
    error,
    hasExisting,
    canContinue,
    useExisting,
    submit,
  } = useWalletStep(onLinked)
  return (
    <Screen bg={BG.white}>
      <div className="flex min-h-dvh flex-col px-6 pb-7 pt-7">
        <div className="-mx-1 flex items-center gap-3">
          <IconButton
            label="Sign out"
            onClick={() => {
              clearKey()
              void auth.signOut()
            }}
            soft
          >
            <Icon name="back" />
          </IconButton>
          <div className="flex flex-1 gap-1.5" aria-hidden="true">
            <span className="h-1 flex-1 rounded-sm bg-ink" />
            <span className="h-1 flex-1 rounded-sm bg-ink" />
            <span className="h-1 flex-1 rounded-sm bg-[#e5e7ee]" />
          </div>
        </div>
        <Reveal delay={0.05}>
          <h1 className="mt-8 text-[32px] font-semibold leading-[1.1] tracking-[-0.02em]">Set up your wallet</h1>
          <p className="mt-3 text-base leading-normal text-body">
            Your wallet holds the testnet USDC you use for calls on Arc Testnet.
          </p>
        </Reveal>

        <Reveal delay={0.15} className="mt-7 flex flex-col gap-3.5">
          <div className="flex flex-col gap-3.5" role="radiogroup" aria-label="Wallet type">
            {hasExisting && (
              <button
                type="button"
                onClick={useExisting}
                disabled={busy}
                className="rounded-[22px] border-[1.5px] border-line bg-white p-[18px] text-left disabled:opacity-45"
              >
                <div className="text-lg font-semibold">Use my existing wallet</div>
                <div className="mt-1 text-sm leading-normal text-body">
                  A wallet is already linked to your login. Use it as it is.
                </div>
              </button>
            )}
            <button
              type="button"
              role="radio"
              aria-checked={choice === 'create'}
              onClick={() => setChoice('create')}
              className={`block w-full rounded-[22px] p-[18px] text-left transition-colors ${
                choice === 'create' ? 'border-2 border-[#3b82f6] bg-[#f3f7ff]' : 'border-[1.5px] border-line bg-white'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`grid h-11 w-11 place-items-center rounded-[14px] ${
                    choice === 'create'
                      ? 'bg-gradient-to-br from-mint to-[#3b82f6] text-white'
                      : 'bg-chip text-ink'
                  }`}
                >
                  <Icon name="shield" />
                </span>
                <span className="rounded-full bg-goodSoft px-2.5 py-1 text-xs font-semibold text-good">
                  Recommended
                </span>
              </div>
              <div className="mt-3.5 text-lg font-semibold">Create a new wallet</div>
              <div className="mt-1 text-sm leading-normal text-body">
                Made for you in seconds. Export your key any time from Wallet.
              </div>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={choice === 'import'}
              onClick={() => setChoice('import')}
              className={`block w-full rounded-[22px] p-[18px] text-left transition-colors ${
                choice === 'import' ? 'border-2 border-[#3b82f6] bg-[#f3f7ff]' : 'border-[1.5px] border-line bg-white'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`grid h-11 w-11 place-items-center rounded-[14px] ${
                    choice === 'import'
                      ? 'bg-gradient-to-br from-mint to-[#3b82f6] text-white'
                      : 'bg-chip text-ink'
                  }`}
                >
                  <Icon name="download" />
                </span>
              </div>
              <div className="mt-3.5 text-lg font-semibold">Import a wallet</div>
              <div className="mt-1 text-sm leading-normal text-body">
                Use a testnet EVM wallet you already own with its private key.
              </div>
            </button>
          </div>
        </Reveal>

        <AnimatePresence mode="wait" initial={false}>
          {choice === 'import' ? (
            <motion.div
              key="import"
              className="mt-4"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: EASE }}
            >
              <p className="text-[13px] leading-normal text-bad">
                Never import a key holding real funds. The key is sent straight to Privy and cleared before submission.
              </p>
              <input
                ref={keyInput}
                className="field mono mt-3 !text-sm"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="0x... private key"
                onChange={(e) => validateKey(e.target.value.trim())}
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
              Testnet only. No real funds are at risk.
            </motion.p>
          )}
        </AnimatePresence>

        {error && (
          <p role="alert" className="mt-3 text-sm text-bad">
            {error}
          </p>
        )}

        <div className="mt-auto pt-8">
          <PrimaryButton disabled={!canContinue || busy} onClick={submit}>
            {busy ? (choice === 'create' ? 'Creating…' : 'Importing…') : 'Continue'}
          </PrimaryButton>
        </div>
      </div>
    </Screen>
  )
}
