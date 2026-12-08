import { useCallback, useState } from 'react'
import {
  BookOpen,
  CircleUserRound,
  Clock3,
  ContactRound,
  Headphones,
  History,
  Menu,
  Phone,
  RadioTower,
  Wallet,
  X,
} from 'lucide-react'
import { IdentityCard } from './IdentityCard'
import { CallPanel, type Run } from './CallPanel'
import {
  ContactsPanel,
  DevicePanel,
  EarningsPanel,
  NotificationsPanel,
  RateForm,
  RecentEmpty,
  RecentList,
  WalletCard,
} from './AccountPanels'
import { DialForm, HelpLink } from './DialForm'
import type { WorkspaceProps } from './workspace-types'
import { dialTarget } from '@shared/nomino-id'

export type {
  WorkspaceProps,
  Account,
  Recent,
  Contact,
  WebCall,
  ProfileUpdate,
  Quote,
} from './workspace-types'

const pages = [
  { name: 'Dial', icon: Phone },
  { name: 'Recents', icon: History },
  { name: 'Contacts', icon: ContactRound },
  { name: 'Earnings', icon: Wallet },
  { name: 'Profile', icon: CircleUserRound },
] as const
type Page = (typeof pages)[number]['name']
const descriptions: Record<Page, string> = {
  Dial: 'Make a call using a Nomino ID or handle.',
  Recents: 'Review your call history and return a call.',
  Contacts: 'Manage who can reach you for free.',
  Earnings: 'Track the test USDC earned from your calls.',
  Profile: 'Manage your calling identity, rate and wallet.',
}
function Brand() {
  return (
    <a className="ws-brand" href="/" aria-label="Nomino home">
      <span className="ws-mark" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
        <i />
      </span>
      Nomino
    </a>
  )
}
function rememberedTarget(initial?: string) {
  if (initial) return initial
  try {
    const value = sessionStorage.getItem('nomino:dial-draft')
    return (value && dialTarget(value)) || ''
  } catch {
    return ''
  }
}
export function Workspace(props: WorkspaceProps) {
  const { account } = props
  const auth = props.authStatus ?? (account ? 'signed-in' : 'unconfigured')
  const signedIn = Boolean(account && auth === 'signed-in')
  const [page, setPage] = useState<Page>('Dial')
  const [menu, setMenu] = useState(false)
  const [target, setTarget] = useState(() => rememberedTarget(props.initialTarget))
  const [dialVersion, setDialVersion] = useState(0)
  const [message, setMessage] = useState('')
  const [isError, setIsError] = useState(false)
  const run: Run = useCallback(async (action, success) => {
    if (!action) return
    setMessage('')
    setIsError(false)
    try {
      await action()
      if (success) setMessage(success)
    } catch (err) {
      setIsError(true)
      setMessage(err instanceof Error ? err.message : 'Please try again.')
    }
  }, [])
  function navigate(next: Page) {
    setPage(next)
    setMenu(false)
    setMessage('')
    window.scrollTo({ top: 0 })
  }
  function redial(peer: string) {
    setTarget(peer)
    setDialVersion((v) => v + 1)
    navigate('Dial')
  }
  const recentRows = props.recents ?? []
  const hasAuth = Boolean(props.onSignIn && auth !== 'loading')
  const status = props.notice || message
  const name = account?.displayName || (account?.handle ? '@' + account.handle : 'My profile')
  return (
    <div className="ws">
      <a href="#workspace-main" className="ws-skip">
        Skip to workspace
      </a>
      <aside className={'ws-sidebar' + (menu ? ' ws-sidebar-open' : '')}>
        <div className="ws-side-top">
          <Brand />
          <button
            className="ws-mobile-only ws-light"
            onClick={() => setMenu(false)}
            aria-label="Close navigation"
          >
            <X size={20} />
          </button>
        </div>
        <nav aria-label="Workspace navigation">
          {pages.map(({ name: tab, icon: Icon }) => (
            <button key={tab} aria-current={page === tab ? 'page' : undefined} onClick={() => navigate(tab)}>
              <Icon size={19} strokeWidth={1.7} />
              {tab}
            </button>
          ))}
        </nav>
        <div className="ws-side-bottom">
          <BookOpen size={17} />
          <HelpLink />
        </div>
      </aside>
      {menu && <button className="ws-scrim" aria-label="Close navigation" onClick={() => setMenu(false)} />}
      <div className="ws-shell">
        <header className="ws-topbar">
          <div className="ws-crumb">
            <button
              className="ws-mobile-only ws-light"
              aria-expanded={menu}
              aria-label="Open navigation"
              onClick={() => setMenu(true)}
            >
              <Menu size={21} />
            </button>
            <span>Workspace</span>
            <span aria-hidden="true">/</span>
            <strong>{page}</strong>
          </div>
          <div className="ws-top-actions">
            <span className="ws-network">
              <RadioTower size={15} />
              Arc Testnet
            </span>
            {signedIn ? (
              <button className="ws-user" onClick={() => navigate('Profile')}>
                <CircleUserRound size={18} />
                <span>{name}</span>
              </button>
            ) : (
              <button className="ws-secondary" disabled={!hasAuth} onClick={() => void run(props.onSignIn)}>
                {auth === 'loading' ? 'Connecting…' : 'Sign in'}
              </button>
            )}
          </div>
        </header>
        <main className="ws-main" id="workspace-main">
          {signedIn && (
            <div className="ws-banner">
              <Headphones size={16} />
              Keep Nomino open to receive calls.
            </div>
          )}
          {props.call && <CallPanel key={props.call.id} actions={props} call={props.call} run={run} />}
          <div className="ws-page-head">
            <h1>{page}</h1>
            <p>{descriptions[page]}</p>
          </div>
          {auth === 'unconfigured' && (
            <div className="ws-config" role="status">
              <span className="ws-notice-dot" aria-hidden="true"></span>
              <span>
                Sign-in is unavailable. Set <code>VITE_PRIVY_APP_ID</code> to connect this local workspace.
              </span>
            </div>
          )}
          {status && (
            <p
              className={isError ? 'ws-alert ws-alert-error' : 'ws-alert'}
              role={isError ? 'alert' : 'status'}
            >
              {status}
            </p>
          )}
          {signedIn && account?.rateConfirmed === false && page !== 'Profile' && (
            <div className="ws-prompt">
              <span>Confirm your calling rate to finish setting up.</span>
              <button className="ws-link" onClick={() => navigate('Profile')}>
                Review rate
              </button>
            </div>
          )}
          <div key={page} className="ws-page">
            {page === 'Dial' && (
              <div className="ws-grid">
                <div className="ws-col">
                  <DialForm
                    key={dialVersion}
                    initial={target}
                    actions={props}
                    run={run}
                    signedIn={signedIn}
                  />
                  <section className="ws-box ws-recent">
                    <div className="ws-row">
                      <h2>Recent calls</h2>
                      <button className="ws-link" onClick={() => navigate('Recents')}>
                        View all
                      </button>
                    </div>
                    {recentRows.length ? (
                      <RecentList rows={recentRows.slice(0, 3)} onDial={redial} />
                    ) : (
                      <RecentEmpty signedIn={signedIn} />
                    )}
                  </section>
                </div>
                <div className="ws-col">
                  <IdentityCard key={account?.nominoId} account={account} run={run} />
                  <WalletCard actions={props} run={run} />
                </div>
              </div>
            )}
            {page === 'Recents' && (
              <section className="ws-box">
                <div className="ws-row">
                  <h2>Call history</h2>
                  <Clock3 size={19} />
                </div>
                {recentRows.length ? (
                  <RecentList rows={recentRows} onDial={redial} />
                ) : (
                  <RecentEmpty signedIn={signedIn} />
                )}
              </section>
            )}
            {page === 'Contacts' && <ContactsPanel actions={props} run={run} onDial={redial} />}
            {page === 'Earnings' && <EarningsPanel actions={props} run={run} />}
            {page === 'Profile' && (
              <div className="ws-grid">
                <div className="ws-col">
                  {account ? (
                    <RateForm key={account.nominoId} account={account} actions={props} run={run} />
                  ) : (
                    <section className="ws-box">
                      <span className="ws-section-icon">
                        <CircleUserRound size={22} />
                      </span>
                      <h2>Your calling profile</h2>
                      <p className="ws-intro">
                        Sign in to choose a handle, set your rate and share your Nomino ID.
                      </p>
                      <button
                        className="ws-primary"
                        disabled={!hasAuth}
                        onClick={() => void run(props.onSignIn)}
                      >
                        Sign in
                      </button>
                    </section>
                  )}
                  <DevicePanel run={run} />
                  {signedIn && props.onEnableNotifications && (
                    <NotificationsPanel actions={props} run={run} />
                  )}
                  {signedIn && props.onSignOut && (
                    <button className="ws-secondary ws-signout" onClick={() => void run(props.onSignOut)}>
                      Sign out
                    </button>
                  )}
                </div>
                <div className="ws-col">
                  <IdentityCard key={account?.nominoId} account={account} run={run} />
                  <WalletCard actions={props} run={run} />
                  {account?.address && (
                    <section className="ws-box ws-compact">
                      <h3>Wallet address</h3>
                      <p className="ws-address">{account.address}</p>
                    </section>
                  )}
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
export default Workspace
