import { PrivyStuckHint } from '@/components/PrivyStuckHint'
import type { Account } from './workspace-types'
import { useEmailStep, useUsernameStep, useWalletStep } from '@/hooks/useOnboardingSteps'
import { shortAddr } from '@/lib/format'
import { Slides } from '@/ui/motion'
import { WebAuthShell, type WebAuthStage } from '@/web/WebAuthShell'
import { WebDoneView, WebUsernameView, WebVerifyView, WebWalletSetupView, WebWelcomeView } from '@/web/auth-views'

/**
 * The web version's onboarding: the same steps and the same hooks as the phone app, drawn as a split card for a wide
 * screen. The app's own onboarding lives in src/components/OnboardingPage.tsx.
 */

export interface OnboardingAuth {
  user?: Account | null
  status: 'loading' | 'signed-out' | 'signed-in' | 'signing'
  needs: 'username' | 'wallet' | null
  signedIn: boolean
  emailBusy: boolean
  error: string | null
  clearError: () => void
  signInWithGoogle: () => void
  sendEmailCode: (email: string) => Promise<boolean>
  verifyEmailCode: (code: string) => Promise<void>
  signOut: () => Promise<void>
  retry?: () => void
}
type Auth = OnboardingAuth

const STAGE_ORDER: Record<WebAuthStage, number> = { welcome: 0, verify: 1, username: 2, wallet: 3, done: 4 }
const FAUCET = 'https://faucet.circle.com'

export function WebOnboarding({ auth, finished, onWalletLinked, onDone }: { auth: Auth; finished: boolean; onWalletLinked: () => void; onDone: () => void }) {
  const emailStep = useEmailStep(auth)
  const waiting = auth.status === 'loading' || auth.status === 'signing'
  const stage: WebAuthStage = finished ? 'done' : !auth.signedIn ? (emailStep.email ? 'verify' : 'welcome') : auth.needs === 'username' ? 'username' : 'wallet'

  return (
    <WebAuthShell stage={stage}>
      <Slides id={stage} order={STAGE_ORDER[stage]} className="flex flex-col" innerClassName="flex flex-col">
        {stage === 'verify' && emailStep.email && (
          <WebVerifyView
            email={emailStep.email}
            busy={auth.emailBusy || waiting}
            error={auth.error}
            resendIn={emailStep.resendIn}
            onVerify={(code) => void auth.verifyEmailCode(code)}
            onResend={() => void emailStep.send(emailStep.email!)}
            onBack={emailStep.back}
          />
        )}
        {stage === 'welcome' && (
          <WebWelcomeView
            busy={auth.emailBusy || waiting}
            error={auth.error}
            onGoogle={auth.signInWithGoogle}
            onEmail={(address) => void emailStep.send(address)}
            hint={
              <>
                {auth.retry && <button className="mt-3 text-brand" onClick={auth.retry}>Retry sign-in</button>}
                <PrivyStuckHint loading={auth.status === 'loading'} />
              </>
            }
          />
        )}
        {stage === 'username' && <UsernameStep auth={auth} />}
        {stage === 'wallet' && <WalletStep auth={auth} onLinked={onWalletLinked} />}
        {stage === 'done' && <WebDoneView handle={auth.user?.handle ?? ''} addressShort={shortAddr(auth.user?.address)} faucetUrl={FAUCET} onDone={onDone} />}
      </Slides>
    </WebAuthShell>
  )
}

function UsernameStep({ auth }: { auth: Auth }) {
  const u = useUsernameStep()
  return (
    <WebUsernameView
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

function WalletStep({ auth, onLinked }: { auth: Auth; onLinked: () => void }) {
  const w = useWalletStep(onLinked)
  return (
    <WebWalletSetupView
      choice={w.choice}
      onChoice={w.setChoice}
      keyInput={w.keyInput}
      onPrivateKey={w.validateKey}
      busy={w.busy}
      error={w.error}
      existing={w.hasExisting}
      canContinue={w.canContinue}
      onUseExisting={w.useExisting}
      onContinue={w.submit}
      onBack={() => { w.clearKey(); void auth.signOut() }}
    />
  )
}
