import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { EASE } from '@/ui/motion'

/** Small building blocks of the Nomino design: icons, logo, avatar, pills, bottom navigation. */

const PATHS = {
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10',
  home: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  wallet: 'M3 7h17a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM3 7l13-3v3M17 14h.01',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M19 12H5M11 6l-6 6 6 6',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  mic: 'M5 11a7 7 0 0 0 14 0M12 18v3',
  shield: 'M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z',
  download: 'M12 4v12M7 11l5 5 5-5M5 20h14',
  plus: 'M12 5v14M5 12h14',
  copy: 'M5 15V6a2 2 0 0 1 2-2h8',
  down: 'M6 9l6 6 6-6',
  check: 'M5 12l5 5 9-10',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
      {name === 'settings' && (
        <>
          <circle cx="16" cy="7" r="2" />
          <circle cx="8" cy="17" r="2" />
        </>
      )}
      {name === 'mic' && <rect x="9" y="3" width="6" height="12" rx="3" />}
      {name === 'copy' && <rect x="9" y="9" width="11" height="11" rx="2" />}
    </svg>
  )
}

/** The Nomino mark on its own: a dark tile with four gently breathing sound bars. */
export function LogoMark({ size = 36, breathing = true }: { size?: number; breathing?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden="true">
      <rect width="36" height="36" rx="11" fill="#1d2330" />
      {['M9 18h3', 'M15 12v12', 'M21 8v20', 'M27 14v8'].map((d, i) => (
        <motion.path
          key={d}
          d={d}
          stroke="#3fd6a6"
          strokeWidth="3"
          strokeLinecap="round"
          style={{ originX: '50%', originY: '50%', transformBox: 'fill-box' }}
          initial={{ scaleY: 0, opacity: 0 }}
          animate={
            breathing
              ? { scaleY: [0.76, 1.08, 0.84, 1, 0.76], opacity: 1 }
              : { scaleY: 1, opacity: 1 }
          }
          transition={
            breathing
              ? {
                  scaleY: { delay: 0.25 + i * 0.24, duration: 4.8, repeat: Infinity, ease: 'easeInOut' },
                  opacity: { delay: 0.14 + i * 0.1, duration: 0.72, ease: EASE },
                }
              : { delay: 0.15 + i * 0.08, duration: 0.5, ease: EASE }
          }
        />
      ))}
    </svg>
  )
}

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className="text-[26px] font-bold tracking-[-0.03em]">Nomino</span>
    </div>
  )
}

/**
 * Google's standard four-colour "G", as published in Google's brand assets. Google's sign-in rules say the G must keep
 * these colours and sit on a white button, and the button must carry an action label such as "Continue with Google".
 */
export function GoogleG({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 256 262" aria-hidden="true">
      <path
        fill="#4285f4"
        d="M255.878 133.451c0-10.734-.871-18.567-2.756-26.69H130.55v48.448h71.947c-1.45 12.04-9.283 30.172-26.69 42.356l-.244 1.622l38.755 30.023l2.685.268c24.659-22.774 38.875-56.282 38.875-96.027"
      />
      <path
        fill="#34a853"
        d="M130.55 261.1c35.248 0 64.839-11.605 86.453-31.622l-41.196-31.913c-11.024 7.688-25.82 13.055-45.257 13.055c-34.523 0-63.824-22.773-74.269-54.25l-1.531.13l-40.298 31.187l-.527 1.465C35.393 231.798 79.49 261.1 130.55 261.1"
      />
      <path
        fill="#fbbc05"
        d="M56.281 156.37c-2.756-8.123-4.351-16.827-4.351-25.82c0-8.994 1.595-17.697 4.206-25.82l-.073-1.73L15.26 71.312l-1.335.635C5.077 89.644 0 109.517 0 130.55s5.077 40.905 13.925 58.602z"
      />
      <path
        fill="#eb4335"
        d="M130.55 50.479c24.514 0 41.05 10.589 50.479 19.438l36.844-35.974C195.245 12.91 165.798 0 130.55 0C79.49 0 35.393 29.301 13.925 71.947l42.211 32.783c10.59-31.477 39.891-54.251 74.414-54.251"
      />
    </svg>
  )
}

/** Google's button: standard-colour G on white, an action label, and the same size as the other sign-in options. */
export function GoogleButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex h-14 w-full items-center justify-center gap-3 rounded-full bg-white text-base text-[#1f1f1f] shadow-[inset_0_0_0_1px_#747775] transition duration-150 active:scale-[0.98] disabled:opacity-45 disabled:active:scale-100"
      style={{ fontFamily: 'Roboto, Inter, system-ui, sans-serif', fontWeight: 500 }}
    >
      <GoogleG size={22} />
      Continue with Google
    </button>
  )
}

const AVATAR_TONES = ['#f9c6dc', '#c9dcff', '#d6f6e6', '#fde7b8', '#e2d4fb']

export function initialsOf(name: string): string {
  const clean = name.replace(/^@/, '').replace(/^0x/, '')
  const parts = clean.split(/[\s._-]+/).filter(Boolean)
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : clean.slice(0, 2)
  return letters.toUpperCase()
}

export function Avatar({ name, src, size = 44 }: { name: string; src?: string | null; size?: number }) {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return (
    <span
      className="grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold text-ink"
      style={{ width: size, height: size, background: AVATAR_TONES[h % AVATAR_TONES.length], fontSize: size > 42 ? 14 : 13 }}
    >
      {src ? <img src={src} alt={name} className="h-full w-full object-cover" /> : initialsOf(name)}
    </span>
  )
}

type Tone = 'good' | 'brand' | 'bad' | 'neutral'
const TONES: Record<Tone, string> = {
  good: 'bg-goodSoft text-good',
  brand: 'bg-[#e8f0ff] text-brand',
  bad: 'bg-badSoft text-bad',
  neutral: 'bg-chip text-body',
}

export function Pill({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${TONES[tone]}`}>{children}</span>
}

export function IconButton({ label, onClick, children, soft = false }: { label: string; onClick?: () => void; children: ReactNode; soft?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink ${soft ? 'bg-[#f1f2f6]' : 'bg-white/65'}`}
    >
      {children}
    </button>
  )
}

export type Tab = 'home' | 'calls' | 'wallet'

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'calls', label: 'Calls', icon: 'list' },
  { id: 'wallet', label: 'Wallet', icon: 'wallet' },
]

/** Floating bottom bar with the three tabs and the round "new call" button. */
export function BottomNav({ tab, onTab, onNewCall }: { tab: Tab; onTab: (t: Tab) => void; onNewCall: () => void }) {
  return (
    <motion.nav
      className="fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-[430px] items-center gap-3 px-5 pb-[max(1.75rem,env(safe-area-inset-bottom))]"
      aria-label="Main"
      initial={{ y: 90, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.84, delay: 0.14, ease: EASE }}
    >
      <div className="flex h-16 flex-1 items-center justify-around rounded-full border border-white/70 bg-white/85 px-3 shadow-nav backdrop-blur-xl">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-label={t.label}
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => onTab(t.id)}
            className={`relative grid h-12 w-12 place-items-center rounded-full transition-colors ${tab === t.id ? 'text-brand' : 'text-ink'}`}
          >
            {tab === t.id && (
              <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-full bg-brandSoft" transition={{ type: 'spring', stiffness: 220, damping: 28 }} />
            )}
            <span className="relative">
              <Icon name={t.icon} />
            </span>
          </button>
        ))}
      </div>
      <motion.button
        type="button"
        aria-label="New call"
        onClick={onNewCall}
        whileTap={{ scale: 0.9 }}
        whileHover={{ scale: 1.05 }}
        animate={{ boxShadow: ['0 10px 26px -6px rgba(37,99,235,0.42)', '0 14px 32px -4px rgba(63,214,166,0.52)', '0 10px 26px -6px rgba(37,99,235,0.42)'] }}
        transition={{ boxShadow: { duration: 6.8, repeat: Infinity, ease: 'easeInOut' }, type: 'spring', stiffness: 260, damping: 24 }}
        className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-gradient-to-br from-mint to-[#2563eb] text-white shadow-fab"
      >
        <Icon name="phone" size={24} />
      </motion.button>
    </motion.nav>
  )
}

/** Page frame: one mobile column, with the design's per-screen background. */
export function Screen({ bg, children, padBottom = false }: { bg: string; children: ReactNode; padBottom?: boolean }) {
  return (
    <div className="min-h-dvh pt-[env(safe-area-inset-top)]" style={{ background: bg }}>
      <div className={`mx-auto min-h-dvh w-full max-w-[430px] ${padBottom ? 'pb-36' : ''}`}>{children}</div>
    </div>
  )
}

export const BG = {
  hero: 'linear-gradient(165deg,#d6f6e6 0%,#dce8ff 32%,#f4f5f9 62%)',
  welcome: 'linear-gradient(170deg,#d6f6e6 0%,#dce8ff 40%,#f7f8fb 70%)',
  canvas: '#f5f6f9',
  white: '#ffffff',
} as const

export function PrimaryButton({ children, onClick, disabled, type = 'button' }: { children: ReactNode; onClick?: () => void; disabled?: boolean; type?: 'button' | 'submit' }) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className="h-14 w-full rounded-full bg-ink text-base font-semibold text-white transition duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100"
    >
      {children}
    </button>
  )
}

export function OutlineButton({ children, onClick, disabled }: { children: ReactNode; onClick?: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="h-14 w-full rounded-full bg-white text-base font-semibold text-ink shadow-[inset_0_0_0_1.5px_#1d2330] transition duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100"
    >
      {children}
    </button>
  )
}

export function GhostButton({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className="h-12 w-full rounded-full text-base font-medium text-body transition active:opacity-60">
      {children}
    </button>
  )
}
