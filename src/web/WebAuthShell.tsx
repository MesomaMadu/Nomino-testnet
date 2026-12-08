import type { ReactNode } from 'react'
import { motion, useReducedMotion, type MotionStyle } from 'framer-motion'
import { Lock, RotateCcw, Timer } from 'lucide-react'
import { Logo } from '@/ui/kit'

export type WebAuthStage = 'welcome' | 'verify' | 'username' | 'wallet' | 'done'

/** Soft glass spheres behind the panel text. Decorative only. */
function Sphere({ className, delay = 0, style }: { className: string; delay?: number; style?: MotionStyle }) {
  const reduce = useReducedMotion()
  return (
    <motion.span
      aria-hidden="true"
      className={`absolute rounded-full ${className}`}
      style={style}
      animate={reduce ? undefined : { y: [0, -14, 0] }}
      transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut', delay }}
    />
  )
}

/** The left half of the web sign-up page: brand, the promise in one line, and what protects the caller. */
function BrandPanel() {
  return (
    <aside
      className="relative hidden w-1/2 shrink-0 flex-col justify-between overflow-hidden rounded-[22px] p-7 lg:flex"
      style={{ background: 'linear-gradient(160deg,#f1fbf6 0%,#e9f0ff 52%,#f5f8ff 100%)' }}
    >
      <Sphere className="-top-24 left-[10%] h-[340px] w-[340px] border border-white/70 bg-gradient-to-br from-white/90 to-white/20" />
      <Sphere
        className="-right-14 top-[36%] h-[230px] w-[230px] shadow-[0_30px_60px_-20px_rgba(59,130,246,0.55)]"
        delay={1.2}
        style={{ background: 'radial-gradient(circle at 32% 28%, #9fd0ff, #3b82f6 68%)' }}
      />
      <Sphere className="-bottom-24 -right-20 h-[380px] w-[380px] border border-white/60 bg-gradient-to-br from-white/70 to-[#cfe0ff]/30" delay={0.6} />
      <Sphere
        className="-left-10 top-[44%] h-[84px] w-[84px] shadow-[0_18px_40px_-14px_rgba(59,130,246,0.6)]"
        delay={2}
        style={{ background: 'radial-gradient(circle at 32% 28%, #9fe9cf, #3fd6a6 70%)' }}
      />

      <div className="relative">
        <a href="/" aria-label="Nomino">
          <Logo size={30} />
        </a>
      </div>

      <div className="relative">
        <h2 className="text-[32px] font-semibold leading-[1.1] tracking-[-0.03em]">
          Talk by the second.
          <br />
          <span className="bg-gradient-to-r from-[#1fc795] to-[#2563eb] bg-clip-text text-transparent">Pay by the second.</span>
        </h2>
        <p className="mt-3 max-w-[420px] text-[15px] leading-relaxed text-body">
          Your budget is locked in escrow before the phone rings. You sign one small payment per block, and whatever you don’t use comes back to you.
        </p>
        <div className="mt-6 flex items-center gap-4 rounded-2xl border border-white/80 bg-white/60 p-3.5 backdrop-blur-md">
          <div className="flex -space-x-2">
            {[Timer, Lock, RotateCcw].map((Icon, i) => (
              <span key={i} className="grid h-10 w-10 place-items-center rounded-full border-2 border-white bg-gradient-to-br from-mint to-[#3b82f6] text-white">
                <Icon size={17} />
              </span>
            ))}
          </div>
          <div>
            <div className="text-[15px] font-semibold">Escrow-protected calls</div>
            <div className="text-[13px] text-mute">Testnet only, so no real funds are ever at risk.</div>
          </div>
        </div>
      </div>
    </aside>
  )
}

/**
 * The page around every web onboarding step: a white card on soft grey, brand panel on the left, the current step on the
 * right. Only the step slides, the panel stays put. (The app has its own phone-sized onboarding in src/ui.)
 */
export function WebAuthShell({ children }: { stage: WebAuthStage; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center overflow-x-clip bg-[#e6e7eb] p-3 sm:p-6">
      <div className="relative flex min-h-[min(780px,calc(100dvh-48px))] w-full max-w-[1180px] flex-col overflow-hidden rounded-[28px] bg-white p-3.5 shadow-[0_24px_70px_-30px_rgba(30,50,90,0.3)] lg:flex-row">
        <BrandPanel />
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 lg:px-10">
          <div className="flex w-full max-w-[400px] flex-col">{children}</div>
        </div>
      </div>
    </div>
  )
}
