import { useState, type ReactNode } from 'react'
import { AnimatePresence, motion, type Variants } from 'framer-motion'

/** Shared breathing & liquid motion primitives for Nomino screens. */

export const EASE = [0.22, 1, 0.36, 1] as const
export const SILK = [0.16, 1, 0.3, 1] as const

const slide: Variants = {
  enter: (d: number) => ({ x: d * 44, scale: 0.97, opacity: 0 }),
  center: { x: 0, scale: 1, opacity: 1 },
  exit: (d: number) => ({ x: d * -28, scale: 0.955, opacity: 0 }),
}

/**
 * Depth-scaled directional slide transition inspired by fluid mobile decks:
 * incoming screens glide cleanly forward while outgoing screens softly recede.
 */
export function Slides({
  id,
  order,
  children,
  className = '',
  innerClassName = '',
}: {
  id: string
  order: number
  children: ReactNode
  className?: string
  innerClassName?: string
}) {
  const [track, setTrack] = useState({ order, dir: 1 })
  if (order !== track.order) setTrack({ order, dir: order > track.order ? 1 : -1 })
  return (
    <div className={`relative overflow-x-clip ${className}`}>
      <AnimatePresence mode="popLayout" initial={false} custom={track.dir}>
        <motion.div
          key={id}
          className={innerClassName}
          custom={track.dir}
          variants={slide}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ duration: 0.82, ease: SILK }}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}

/** Smooth cross-scale fade between sibling views. */
export function Fade({ id, children }: { id: string; children: ReactNode }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={id}
        initial={{ opacity: 0, scale: 0.985 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.985 }}
        transition={{ duration: 0.48, ease: SILK }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  )
}

/** Zoom-out + rise reveal so content settles naturally into place as screens enter. */
export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 22, scale: 1.04 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.92, delay, ease: SILK }}
    >
      {children}
    </motion.div>
  )
}

/** Full-screen spring sheet that rises smoothly from the bottom edge. */
export function SheetPresence({ show, children, id }: { show: boolean; children: ReactNode; id: string }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key={id}
          className="fixed inset-0 z-40 overflow-y-auto overscroll-contain"
          initial={{ y: '100%', opacity: 0.6 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: '100%', opacity: 0.5 }}
          transition={{ type: 'spring', stiffness: 165, damping: 26, mass: 1.15 }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** Soft, living atmospheric top bloom (pure GPU transform/opacity) that makes screens feel alive. */
export function BreathingAura({ variant = 'sky' }: { variant?: 'sky' | 'mint' }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[56vh] overflow-hidden" aria-hidden="true">
      <motion.div
        className="absolute -left-[18%] -top-[22%] h-[420px] w-[136%] rounded-full blur-3xl"
        style={{
          background:
            variant === 'sky'
              ? 'radial-gradient(ellipse at 50% 35%, rgba(59,130,246,0.44) 0%, rgba(63,214,166,0.24) 48%, rgba(255,255,255,0) 76%)'
              : 'radial-gradient(ellipse at 42% 30%, rgba(63,214,166,0.34) 0%, rgba(59,130,246,0.22) 52%, rgba(255,255,255,0) 76%)',
        }}
        animate={{ scale: [1, 1.07, 0.98, 1], y: [0, 10, -6, 0], opacity: [0.85, 1, 0.88, 0.85] }}
        transition={{ duration: 12.5, repeat: Infinity, ease: 'easeInOut' }}
      />
    </div>
  )
}

/** Luminous living voice orb for active/ringing calls — breathes organically and quiets when muted. */
export function LivingVoiceOrb({
  state = 'active',
  size = 128,
}: {
  state?: 'ringing' | 'active' | 'muted'
  size?: number
}) {
  const fast = state === 'ringing'
  const muted = state === 'muted'
  return (
    <div className="relative grid place-items-center" style={{ width: size * 1.45, height: size * 1.45 }} aria-hidden="true">
      {/* Outer acoustic halo */}
      <motion.span
        className="absolute rounded-full"
        style={{
          width: size * 1.32,
          height: size * 1.32,
          background: 'radial-gradient(circle, rgba(96,195,255,0.42) 0%, rgba(37,99,235,0.08) 62%, transparent 74%)',
        }}
        animate={
          muted
            ? { scale: 0.94, opacity: 0.3 }
            : fast
              ? { scale: [0.92, 1.24, 0.92], opacity: [0.45, 0.85, 0.45] }
              : { scale: [0.95, 1.12, 0.98, 1.08, 0.95], opacity: [0.55, 0.9, 0.65, 0.85, 0.55] }
        }
        transition={{ duration: fast ? 2.8 : 5.8, repeat: Infinity, ease: 'easeInOut' }}
      />
      {/* Main liquid luminous sphere */}
      <motion.span
        className="relative overflow-hidden rounded-full shadow-[0_0_40px_rgba(96,195,255,0.55),inset_0_0_24px_rgba(255,255,255,0.35)]"
        style={{
          width: size,
          height: size,
          background:
            'radial-gradient(circle at 34% 30%, #9ce8ff 0%, #3b82f6 38%, #1d4ed8 70%, #0b1f66 100%)',
        }}
        animate={
          muted
            ? { scale: 0.9, opacity: 0.6 }
            : fast
              ? { scale: [0.96, 1.08, 0.96], rotate: [0, 180, 360] }
              : { scale: [0.97, 1.05, 0.99, 1.04, 0.97], rotate: [0, 180, 360] }
        }
        transition={{
          scale: { duration: fast ? 2.6 : 5.2, repeat: Infinity, ease: 'easeInOut' },
          rotate: { duration: 22, repeat: Infinity, ease: 'linear' },
        }}
      >
        {/* Swirling internal mint-cyan highlight */}
        <motion.span
          className="absolute -left-2 -top-2 h-[72%] w-[72%] rounded-full blur-md"
          style={{
            background: 'radial-gradient(circle, rgba(63,214,166,0.75) 0%, rgba(125,211,252,0.55) 50%, transparent 72%)',
          }}
          animate={muted ? { x: 0, y: 0 } : { x: [0, 18, 6, 0], y: [0, 10, 20, 0] }}
          transition={{ duration: 8.4, repeat: Infinity, ease: 'easeInOut' }}
        />
      </motion.span>
    </div>
  )
}
