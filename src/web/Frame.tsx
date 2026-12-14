import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Bell, Camera, Clock, Home, LogOut, Phone, Search, Settings, UserRound, Wallet } from 'lucide-react'
import { ProfilePhotoModal, useProfilePhoto } from '@/components/ProfilePhotoModal'
import { SignOutConfirmModal } from '@/components/SignOutConfirmModal'
import { LogoMark } from '@/ui/kit'
import { EASE, SILK } from '@/ui/motion'
import { Backdrop } from '@/web/parts/Backdrop'
import type { AlertItem, WebPage } from '@/web/types'

/** Unslopped Fenco-inspired desktop shell with landing-grade zoom-out motion, alive icons, and profile photo updater. */

const NAV: { id: WebPage; label: string; Icon: typeof Home }[] = [
  { id: 'overview', label: 'Dashboard', Icon: Home },
  { id: 'calls', label: 'Calls', Icon: Clock },
  { id: 'wallet', label: 'Wallets', Icon: Wallet },
  { id: 'account', label: 'Settings', Icon: Settings },
]

const TITLE: Record<WebPage, string> = { overview: 'Dashboard', calls: 'Calls', wallet: 'Wallets', account: 'Settings' }
const SUBTITLE: Record<WebPage, string> = {
  overview: 'Manage your voice calls and Arc USDC balance',
  calls: 'Review call history, settle durations, and redial contacts',
  wallet: 'Manage your Arc Testnet USDC balance, escrow, and wallet keys',
  account: 'Configure your incoming call rate, notifications, and session',
}

function initialsFor(handle: string): string {
  const clean = handle.replace(/^@/, '').trim()
  if (!clean) return 'NM'
  const parts = clean.split(/[\s._-]+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return clean.slice(0, 2).toUpperCase()
}

function RailButton({
  label,
  active,
  pillGroup,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  pillGroup?: string
  onClick: () => void
  children: ReactNode
}) {
  const [pulse, setPulse] = useState(0)
  return (
    <motion.button
      type="button"
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      whileHover={{ scale: 1.07 }}
      whileTap={{ scale: 0.84 }}
      transition={{ type: 'spring', stiffness: 420, damping: 24 }}
      onClick={() => {
        setPulse((n) => n + 1)
        onClick()
      }}
      className={`group relative grid h-11 w-11 place-items-center rounded-full transition-colors duration-200 ${
        active ? 'text-ink' : 'text-[#b8c0ce] hover:text-white'
      }`}
    >
      {active && pillGroup && (
        <motion.span
          layoutId={pillGroup}
          className="absolute inset-0 rounded-full bg-white shadow-sm"
          transition={{ type: 'spring', stiffness: 280, damping: 28 }}
        />
      )}
      <motion.span
        key={pulse}
        className="relative z-10"
        initial={pulse > 0 ? { rotate: -14, scale: 0.85 } : false}
        animate={{ rotate: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 360, damping: 18 }}
      >
        {children}
      </motion.span>
      <span className="pointer-events-none absolute left-[calc(100%+14px)] z-50 -translate-x-1 whitespace-nowrap rounded-lg border border-[#e4e7ee] bg-white px-2.5 py-1.5 text-[12px] font-medium text-ink opacity-0 shadow-[0_8px_20px_-6px_rgba(20,25,35,0.22)] transition-[opacity,transform] duration-200 group-hover:translate-x-0 group-hover:opacity-100">
        {label}
      </span>
    </motion.button>
  )
}

function FloatingPillRail({
  page,
  onPage,
}: {
  page: WebPage
  onPage: (p: WebPage) => void
}) {
  return (
    <aside
      className="fixed bottom-4 left-1/2 z-40 -translate-x-1/2 md:relative md:left-auto md:bottom-auto md:z-40 md:w-[56px] md:shrink-0 md:translate-x-0 md:pt-7"
      aria-label="Main"
    >
      <nav
        aria-label="Primary"
        className="flex flex-row items-center gap-2 rounded-[28px] bg-ink p-1.5 shadow-[0_14px_34px_-10px_rgba(20,25,35,0.45)] md:w-[56px] md:flex-col"
      >
        {NAV.map(({ id, label, Icon }) => (
          <RailButton key={id} label={label} active={page === id} pillGroup="desktop-rail-pill" onClick={() => onPage(id)}>
            <Icon size={18} strokeWidth={1.65} />
          </RailButton>
        ))}
      </nav>
    </aside>
  )
}

function AlertsMenu({ alerts, onPage }: { alerts: AlertItem[]; onPage: (p: WebPage) => void }) {
  const [open, setOpen] = useState(false)
  const [ringKey, setRingKey] = useState(0)
  return (
    <div className="relative">
      <motion.button
        type="button"
        aria-label={`Alerts${alerts.length ? `, ${alerts.length} new` : ''}`}
        aria-expanded={open}
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.88 }}
        onClick={() => {
          setRingKey((n) => n + 1)
          setOpen((o) => !o)
        }}
        className="relative grid h-11 w-11 place-items-center rounded-full border border-[#e4e7ee] bg-white text-ink transition-colors duration-200 hover:bg-chip"
      >
        <motion.span
          key={ringKey}
          initial={ringKey > 0 ? { rotate: -18 } : false}
          animate={{ rotate: [0, 14, -10, 6, 0] }}
          transition={{ duration: 0.55, ease: EASE }}
        >
          <Bell size={18} strokeWidth={1.6} />
        </motion.span>
        {alerts.length > 0 && (
          <motion.span
            animate={{ scale: [1, 1.3, 1] }}
            transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-brand"
            aria-hidden="true"
          />
        )}
      </motion.button>
      <AnimatePresence>
        {open && (
          <>
            <button type="button" aria-label="Close alerts" className="fixed inset-0 z-20 cursor-default" onClick={() => setOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: -8, scale: 1.03 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: 0.28, ease: SILK }}
              className="absolute right-0 top-[calc(100%+8px)] z-30 w-[320px] origin-top-right rounded-2xl border border-[#e4e7ee] bg-white p-2 shadow-[0_16px_38px_-10px_rgba(29,35,48,0.16)]"
            >
              <div className="px-3 pb-1 pt-2 text-[12px] font-medium text-mute">Alerts</div>
              {alerts.length === 0 && <p className="px-3 pb-3 pt-1 text-sm text-mute">You’re all caught up.</p>}
              {alerts.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    setOpen(false)
                    if (a.page) onPage(a.page)
                  }}
                  className="flex w-full gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-canvas"
                >
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${a.tone === 'warn' ? 'bg-[#e6a817]' : 'bg-brand'}`} />
                  <span>
                    <span className="block text-[13px] font-medium text-ink">{a.title}</span>
                    <span className="block text-[12px] leading-snug text-mute">{a.body}</span>
                  </span>
                </button>
              ))}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

function ProfileMenu({
  handle,
  displayName,
  avatarUrl,
  onPage,
  onSignOut,
  onOpenPhoto,
  onOpenAccountContacts,
}: {
  handle: string
  displayName?: string | null
  avatarUrl?: string | null
  onPage: (p: WebPage) => void
  onSignOut: () => void
  onOpenPhoto: () => void
  onOpenAccountContacts?: () => void
}) {
  const [open, setOpen] = useState(false)
  const { photo } = useProfilePhoto(handle, avatarUrl)
  const displayLabel = displayName?.trim() || (handle ? `@${handle}` : '')
  const initials = initialsFor(displayName?.trim() || handle)

  return (
    <div className="relative flex items-center gap-1.5">
      <div className="relative">
        <motion.button
          type="button"
          aria-label={handle ? `Account @${handle}` : 'Account menu'}
          aria-expanded={open}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.9 }}
          onClick={() => setOpen((o) => !o)}
          className="grid h-11 w-11 place-items-center overflow-hidden rounded-full bg-ink text-[13px] font-semibold text-white transition-colors duration-150 hover:bg-inkHover"
        >
          {photo ? <img src={photo} alt="Profile" className="h-full w-full object-cover" /> : initials}
        </motion.button>
        <motion.button
          type="button"
          aria-label="Update profile photo"
          title="Update profile photo"
          whileHover={{ scale: 1.14 }}
          whileTap={{ scale: 0.85 }}
          onClick={(e) => {
            e.stopPropagation()
            onOpenPhoto()
          }}
          className="absolute -bottom-0.5 -right-0.5 hidden h-5 w-5 place-items-center rounded-full border-2 border-canvas bg-white text-ink shadow-sm transition-colors hover:bg-brand hover:text-white sm:grid"
        >
          <Camera size={10} strokeWidth={2.2} />
        </motion.button>
      </div>

      <AnimatePresence>
        {open && (
          <>
            <button type="button" aria-label="Close menu" className="fixed inset-0 z-20 cursor-default" onClick={() => setOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: -8, scale: 1.03 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: 0.28, ease: SILK }}
              className="absolute right-0 top-[calc(100%+8px)] z-30 w-56 origin-top-right rounded-2xl border border-[#e4e7ee] bg-white p-1.5 shadow-[0_16px_38px_-10px_rgba(29,35,48,0.16)]"
            >
              {(displayLabel || handle) && (
                <div className="border-b border-hair px-3 py-2">
                  <div className="truncate text-[13px] font-semibold text-ink">{displayLabel || `@${handle}`}</div>
                  {displayName?.trim() && handle && (
                    <div className="truncate text-[11.5px] font-medium text-mute">@{handle}</div>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  onOpenPhoto()
                }}
                className="mt-1 flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] font-medium text-ink transition-colors hover:bg-canvas"
              >
                <Camera size={16} strokeWidth={1.6} /> Update profile photo
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  if (onOpenAccountContacts) onOpenAccountContacts()
                  else onPage('account')
                }}
                className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] font-medium text-ink transition-colors hover:bg-canvas"
              >
                <UserRound size={16} strokeWidth={1.6} /> Account &amp; Contacts
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  onSignOut()
                }}
                className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13px] font-medium text-bad transition-colors hover:bg-badSoft"
              >
                <LogOut size={16} strokeWidth={1.6} /> Sign out
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

export interface FrameProps {
  page: WebPage
  onPage: (p: WebPage) => void
  handle: string
  displayName?: string | null
  avatarUrl?: string | null
  alerts: AlertItem[]
  onNewCall: () => void
  newCallDisabled?: boolean
  onSearch: (q: string) => void
  onSignOut: () => void
  onOpenAccountContacts?: () => void
  photoModalOpen?: boolean
  onPhotoModalChange?: (open: boolean) => void
  children: ReactNode
}

export function Frame({
  page,
  onPage,
  handle,
  displayName,
  avatarUrl,
  alerts,
  onNewCall,
  newCallDisabled,
  onSearch,
  onSignOut,
  onOpenAccountContacts,
  photoModalOpen: controlledPhotoOpen,
  onPhotoModalChange,
  children,
}: FrameProps) {
  const [q, setQ] = useState('')
  const [internalPhotoOpen, setInternalPhotoOpen] = useState(false)
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const photoModalOpen = controlledPhotoOpen ?? internalPhotoOpen
  const setPhotoModalOpen = onPhotoModalChange ?? setInternalPhotoOpen

  useEffect(() => {
    document.title = `Nomino · ${TITLE[page]}`
  }, [page])

  return (
    <>
      <Backdrop />
      <div className="min-h-dvh p-3 sm:p-5 lg:p-6">
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 1.015 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.72, ease: SILK }}
          className="mx-auto flex min-h-[calc(100dvh-24px)] max-w-[1440px] flex-col gap-6 rounded-[28px] border border-[#e4e7ee] bg-canvas p-4 shadow-[0_24px_60px_-12px_rgba(29,35,48,0.12)] sm:min-h-[calc(100dvh-40px)] sm:p-6 lg:min-h-[calc(100dvh-48px)] lg:p-7"
        >
          {/* Top Utility Header */}
          <header className="z-20 flex shrink-0 items-center justify-between gap-2 sm:gap-4">
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => onPage('overview')}
              className="flex shrink-0 items-center gap-2.5 text-left sm:gap-3"
              aria-label="Nomino home"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-ink sm:h-11 sm:w-11">
                <LogoMark size={34} breathing />
              </span>
              <span className="text-[17px] font-semibold tracking-[-0.025em] text-ink sm:text-[19px]">Nomino</span>
            </motion.button>

            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              <AlertsMenu alerts={alerts} onPage={onPage} />

              <form
                role="search"
                onSubmit={(e) => {
                  e.preventDefault()
                  onSearch(q.trim())
                }}
                className="hidden h-11 w-[210px] items-center gap-2.5 rounded-full border border-[#e4e7ee] bg-white px-4 transition-colors focus-within:border-brand sm:flex"
              >
                <Search size={16} strokeWidth={1.6} className="shrink-0 text-mute" />
                <input
                  aria-label="Search calls"
                  placeholder="Search calls"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  className="w-full min-w-0 bg-transparent text-[13px] text-ink outline-none placeholder:text-mute"
                />
              </form>

              <motion.button
                type="button"
                disabled={newCallDisabled}
                whileHover={newCallDisabled ? undefined : { scale: 1.03 }}
                whileTap={newCallDisabled ? undefined : { scale: 0.94 }}
                transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                onClick={onNewCall}
                className="flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-ink px-3.5 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-inkHover disabled:opacity-50 sm:h-11 sm:gap-2 sm:px-4"
              >
                <Phone size={15} strokeWidth={1.7} /> New call
              </motion.button>

              <ProfileMenu
                handle={handle}
                displayName={displayName}
                avatarUrl={avatarUrl}
                onPage={onPage}
                onSignOut={() => setConfirmSignOut(true)}
                onOpenPhoto={() => setPhotoModalOpen(true)}
                onOpenAccountContacts={onOpenAccountContacts}
              />
            </div>
          </header>

          {/* Body: Floating Pill Rail (bottom dock on mobile, left rail on desktop) + Animated Main Content */}
          <div className="flex min-h-0 flex-1 flex-col gap-6 pb-20 md:flex-row md:pb-0">
            <FloatingPillRail page={page} onPage={onPage} />

            <main className="relative z-10 min-w-0 flex-1">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={page}
                  initial={{ opacity: 0, y: 12, scale: 0.992 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.995 }}
                  transition={{ duration: 0.42, ease: SILK }}
                >
                  {page !== 'overview' && (
                    <div className="mb-5">
                      <h1 className="text-[28px] font-semibold leading-[1.15] tracking-[-0.025em] text-ink sm:text-[32px]">
                        {TITLE[page]}
                      </h1>
                      <p className="mt-1 text-[13px] text-mute">{SUBTITLE[page]}</p>
                    </div>
                  )}
                  {children}
                </motion.div>
              </AnimatePresence>
            </main>
          </div>
        </motion.div>
      </div>

      <ProfilePhotoModal
        open={photoModalOpen}
        handle={handle}
        avatarUrl={avatarUrl}
        initials={initialsFor(displayName?.trim() || handle)}
        onClose={() => setPhotoModalOpen(false)}
      />

      <SignOutConfirmModal
        open={confirmSignOut}
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={() => {
          setConfirmSignOut(false)
          onSignOut()
        }}
      />
    </>
  )
}
