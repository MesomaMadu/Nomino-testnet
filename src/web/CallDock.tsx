import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ChevronDown,
  Lock,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Pin,
  PinOff,
  Volume2,
  VolumeX,
} from 'lucide-react'
import type { CallDescription } from '@/lib/call-view'
import { Avatar } from '@/ui/kit'

/**
 * Unslopped Nomino Web Caller UI (shown ONLY while a call is active between caller & callee):
 * - WhatsApp-style layout: quiet top encryption label, centered peer identity & live timer,
 *   clean circular avatar (zero pulse rings), live equalizer, and smoked-glass bottom capsule
 * - Fluid Samsung S26 Ultra-inspired background wave motion strictly in Nomino's palette
 *   (#141923 obsidian ink, #2563EB cobalt, #3B82F6 focus blue, #3FD6A6 mint)
 * - Retractable hover dock: collapses to a compact capsule and expands smoothly when
 *   the mouse hovers around it (with a Pin button to keep expanded).
 */

export interface CallDockProps {
  call: CallDescription | null
  onMute: () => void
  onHangup: () => void
  onAccept: () => void
  onDecline: () => void
  footer?: ReactNode
}

const SILK: [number, number, number, number] = [0.16, 1, 0.3, 1]

const WAVE_BARS = [
  { min: 4, max: 16, dur: 1.15, delay: 0 },
  { min: 6, max: 22, dur: 0.98, delay: 0.14 },
  { min: 8, max: 28, dur: 1.18, delay: 0.26 },
  { min: 6, max: 20, dur: 0.94, delay: 0.08 },
  { min: 8, max: 26, dur: 1.12, delay: 0.22 },
  { min: 5, max: 20, dur: 1.04, delay: 0.3 },
  { min: 4, max: 14, dur: 1.16, delay: 0.16 },
]

function VoiceEqualizer({ active, compact = false }: { active: boolean; compact?: boolean }) {
  const bars = compact ? WAVE_BARS.slice(1, 5) : WAVE_BARS
  return (
    <span className="inline-flex items-center gap-[3px]" aria-hidden="true">
      {bars.map((b, i) => (
        <motion.span
          key={i}
          className={`rounded-full bg-[#3fd6a6] ${compact ? 'w-[2px]' : 'w-[3px]'}`}
          animate={{
            height: active
              ? [compact ? 4 : b.min, compact ? 13 : b.max, compact ? 5 : b.min + 2]
              : [compact ? 4 : 4, compact ? 8 : 10, compact ? 4 : 4],
            opacity: active ? [0.65, 1, 0.7] : [0.4, 0.72, 0.4],
          }}
          transition={{
            duration: active ? b.dur : 1.9,
            repeat: Infinity,
            ease: 'easeInOut',
            delay: b.delay,
          }}
        />
      ))}
    </span>
  )
}

/**
 * Razor-sharp, 120fps additive-blended liquid-silk wave renderer in Nomino's palette
 * (#070C18 deep obsidian-navy, #2563EB brand cobalt, #3B82F6 electric blue, #3FD6A6 radiant mint).
 *
 * Key craft details:
 * - Fixed HiDPI backing store (760x1040) so hover expand/retract NEVER clears or flickers the canvas.
 * - `globalCompositeOperation = 'screen'` / `'lighter'` where ribbons cross creates crisp,
 *   luminous S26 Ultra silk highlights instead of dull washed-out grey overlays.
 * - 96-point continuous edge-to-edge travelling waves with sharp specular crest filaments.
 */
function NominoFluidBackdrop({ incoming, live }: { incoming: boolean; live: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return

    // Fixed crisp 2x logical resolution: zero resize flicker during Framer Motion layout expand/retract
    const W = 760
    const H = 1040
    canvas.width = W
    canvas.height = H

    // Pre-build static base & vertical sheen gradients once (zero GC churn per frame)
    const baseGrad = ctx.createLinearGradient(0, 0, W * 0.4, H)
    baseGrad.addColorStop(0, '#09142B')
    baseGrad.addColorStop(0.42, '#070E1F')
    baseGrad.addColorStop(1, '#050812')

    const ribbonConfigs = [
      {
        yBase: H * 0.34,
        thickness: 155,
        amp1: 42,
        amp2: 18,
        amp3: 9,
        freq1: 1.35,
        freq2: 2.6,
        freq3: 4.1,
        speed1: 0.48,
        speed2: -0.31,
        speed3: 0.66,
        phase: 0.0,
        bodyTop: incoming ? 'rgba(63, 214, 166, 0.38)' : 'rgba(37, 99, 235, 0.44)',
        bodyMid: 'rgba(37, 99, 235, 0.16)',
        crestMain: incoming ? 'rgba(110, 240, 198, 0.92)' : 'rgba(96, 165, 250, 0.88)',
        crestGlow: incoming ? 'rgba(63, 214, 166, 0.42)' : 'rgba(59, 130, 246, 0.40)',
      },
      {
        yBase: H * 0.45,
        thickness: 185,
        amp1: 50,
        amp2: 22,
        amp3: 10,
        freq1: 1.65,
        freq2: 3.05,
        freq3: 4.7,
        speed1: 0.62,
        speed2: 0.38,
        speed3: -0.54,
        phase: 1.85,
        bodyTop: 'rgba(37, 99, 235, 0.50)',
        bodyMid: 'rgba(63, 214, 166, 0.22)',
        crestMain: 'rgba(63, 214, 166, 0.95)',
        crestGlow: 'rgba(63, 214, 166, 0.46)',
      },
      {
        yBase: H * 0.56,
        thickness: 170,
        amp1: 44,
        amp2: 19,
        amp3: 8,
        freq1: 1.9,
        freq2: 3.4,
        freq3: 5.2,
        speed1: -0.56,
        speed2: 0.42,
        speed3: 0.72,
        phase: 3.45,
        bodyTop: live || incoming ? 'rgba(63, 214, 166, 0.44)' : 'rgba(59, 130, 246, 0.42)',
        bodyMid: 'rgba(37, 99, 235, 0.18)',
        crestMain: live || incoming ? 'rgba(167, 243, 208, 0.96)' : 'rgba(147, 197, 253, 0.92)',
        crestGlow: live || incoming ? 'rgba(63, 214, 166, 0.48)' : 'rgba(59, 130, 246, 0.42)',
      },
      {
        yBase: H * 0.68,
        thickness: 190,
        amp1: 38,
        amp2: 16,
        amp3: 7,
        freq1: 1.45,
        freq2: 2.85,
        freq3: 4.35,
        speed1: 0.7,
        speed2: -0.44,
        speed3: 0.6,
        phase: 5.1,
        bodyTop: 'rgba(29, 78, 216, 0.46)',
        bodyMid: 'rgba(59, 130, 246, 0.14)',
        crestMain: 'rgba(96, 165, 250, 0.86)',
        crestGlow: 'rgba(37, 99, 235, 0.44)',
      },
      {
        yBase: H * 0.80,
        thickness: 160,
        amp1: 30,
        amp2: 13,
        amp3: 6,
        freq1: 1.75,
        freq2: 3.2,
        freq3: 4.9,
        speed1: -0.46,
        speed2: 0.34,
        speed3: -0.58,
        phase: 2.6,
        bodyTop: 'rgba(63, 214, 166, 0.32)',
        bodyMid: 'rgba(29, 78, 216, 0.12)',
        crestMain: 'rgba(110, 240, 198, 0.78)',
        crestGlow: 'rgba(63, 214, 166, 0.34)',
      },
    ]

    // Pre-allocate body gradients & crest gradients per ribbon (reused cleanly every frame)
    const bodyGrads = ribbonConfigs.map((r) => {
      const g = ctx.createLinearGradient(0, r.yBase - 65, W * 0.25, r.yBase + r.thickness + 60)
      g.addColorStop(0, r.bodyTop)
      g.addColorStop(0.52, r.bodyMid)
      g.addColorStop(1, 'rgba(5, 8, 18, 0)')
      return g
    })

    const crestGrads = ribbonConfigs.map((r) => {
      const g = ctx.createLinearGradient(0, 0, W, 0)
      g.addColorStop(0, 'rgba(37, 99, 235, 0.18)')
      g.addColorStop(0.22, r.crestMain)
      g.addColorStop(0.55, 'rgba(224, 247, 240, 0.94)')
      g.addColorStop(0.82, r.crestMain)
      g.addColorStop(1, 'rgba(63, 214, 166, 0.18)')
      return g
    })

    const glowGrads = ribbonConfigs.map((r) => {
      const g = ctx.createLinearGradient(0, 0, W, 0)
      g.addColorStop(0, 'rgba(37, 99, 235, 0.08)')
      g.addColorStop(0.3, r.crestGlow)
      g.addColorStop(0.7, 'rgba(63, 214, 166, 0.42)')
      g.addColorStop(1, 'rgba(37, 99, 235, 0.08)')
      return g
    })

    const STEPS = 96
    const xs = new Float32Array(STEPS + 1)
    const ys = new Float32Array(STEPS + 1)
    for (let i = 0; i <= STEPS; i++) {
      xs[i] = -24 + (i / STEPS) * (W + 48)
    }

    let rafId = 0
    let prev = performance.now()
    let elapsed = 0

    const draw = (now: number) => {
      // Smooth clamped delta-time prevents jumps after tab switches
      const dt = Math.min(0.05, Math.max(0, (now - prev) * 0.001))
      prev = now
      elapsed += dt

      const t = elapsed
      const energy = incoming ? 1.18 : live ? 1.06 : 0.94

      // 1. Deep rich OLED obsidian-cobalt base
      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = baseGrad
      ctx.fillRect(0, 0, W, H)

      // 2. Crisp orbiting Nomino cobalt & mint volumetric studio lights (additive screen blend)
      ctx.globalCompositeOperation = 'screen'
      const l1x = W * (0.26 + 0.22 * Math.sin(t * 0.34))
      const l1y = H * (0.24 + 0.09 * Math.cos(t * 0.28))
      const rad1 = ctx.createRadialGradient(l1x, l1y, 0, l1x, l1y, W * 0.85)
      rad1.addColorStop(0, incoming ? 'rgba(63, 214, 166, 0.42)' : 'rgba(37, 99, 235, 0.52)')
      rad1.addColorStop(0.45, 'rgba(59, 130, 246, 0.18)')
      rad1.addColorStop(1, 'rgba(0, 0, 0, 0)')
      ctx.fillStyle = rad1
      ctx.fillRect(0, 0, W, H)

      const l2x = W * (0.74 + 0.2 * Math.cos(t * 0.3))
      const l2y = H * (0.64 + 0.11 * Math.sin(t * 0.36))
      const rad2 = ctx.createRadialGradient(l2x, l2y, 0, l2x, l2y, W * 0.82)
      rad2.addColorStop(0, live || incoming ? 'rgba(63, 214, 166, 0.44)' : 'rgba(59, 130, 246, 0.38)')
      rad2.addColorStop(0.45, 'rgba(37, 99, 235, 0.16)')
      rad2.addColorStop(1, 'rgba(0, 0, 0, 0)')
      ctx.fillStyle = rad2
      ctx.fillRect(0, 0, W, H)

      // 3. Five luminous overlapping silk wave ribbons with razor-sharp dual-pass crest lighting
      for (let idx = 0; idx < ribbonConfigs.length; idx++) {
        const r = ribbonConfigs[idx]
        const baseY = r.yBase
        const ph = r.phase

        for (let i = 0; i <= STEPS; i++) {
          const u = i / STEPS
          const a = u * Math.PI * 2
          ys[i] =
            baseY +
            (Math.sin(a * r.freq1 - t * r.speed1 * energy + ph) * r.amp1 +
              Math.sin(a * r.freq2 + t * r.speed2 * energy + ph * 1.35) * r.amp2 +
              Math.cos(a * r.freq3 - t * r.speed3 * energy + ph * 0.72) * r.amp3) *
              energy
        }

        // Translucent silk body (screen blend so overlapping waves brighten cleanly!)
        ctx.globalCompositeOperation = 'screen'
        ctx.beginPath()
        ctx.moveTo(xs[0], ys[0])
        for (let i = 1; i < STEPS; i++) {
          const xc = (xs[i] + xs[i + 1]) * 0.5
          const yc = (ys[i] + ys[i + 1]) * 0.5
          ctx.quadraticCurveTo(xs[i], ys[i], xc, yc)
        }
        ctx.lineTo(xs[STEPS], ys[STEPS])
        ctx.lineTo(W + 30, baseY + r.thickness + 140)
        ctx.lineTo(-30, baseY + r.thickness + 140)
        ctx.closePath()
        ctx.fillStyle = bodyGrads[idx]
        ctx.fill()

        // Dual-pass specular silk crest (soft 8px luminous ribbon bloom + razor-sharp 2px highlight filament)
        ctx.globalCompositeOperation = 'lighter'
        ctx.beginPath()
        ctx.moveTo(xs[0], ys[0])
        for (let i = 1; i < STEPS; i++) {
          const xc = (xs[i] + xs[i + 1]) * 0.5
          const yc = (ys[i] + ys[i + 1]) * 0.5
          ctx.quadraticCurveTo(xs[i], ys[i], xc, yc)
        }
        ctx.lineTo(xs[STEPS], ys[STEPS])

        ctx.strokeStyle = glowGrads[idx]
        ctx.lineWidth = 8.5
        ctx.lineCap = 'round'
        ctx.stroke()

        ctx.strokeStyle = crestGrads[idx]
        ctx.lineWidth = 2.1
        ctx.stroke()
      }

      // 4. Subtle top/bottom framing gradient (preserves full mid-wave sharpness & vibrancy!)
      ctx.globalCompositeOperation = 'source-over'
      const frame = ctx.createLinearGradient(0, 0, 0, H)
      frame.addColorStop(0, 'rgba(5, 8, 18, 0.34)')
      frame.addColorStop(0.24, 'rgba(5, 8, 18, 0)')
      frame.addColorStop(0.76, 'rgba(5, 8, 18, 0)')
      frame.addColorStop(1, 'rgba(5, 8, 18, 0.52)')
      ctx.fillStyle = frame
      ctx.fillRect(0, 0, W, H)

      rafId = window.requestAnimationFrame(draw)
    }

    rafId = window.requestAnimationFrame(draw)
    return () => window.cancelAnimationFrame(rafId)
  }, [incoming, live])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full object-cover"
    />
  )
}

export function CallDock({ call, onMute, onHangup, onAccept, onDecline, footer }: CallDockProps) {
  const [hovered, setHovered] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [speakerMuted, setSpeakerMuted] = useState(false)
  const leaveTimer = useRef<number | null>(null)
  const enterTimer = useRef<number | null>(null)

  const ringing = call?.phase === 'incoming'
  const isLive = call?.phase === 'in-call'
  const expanded = Boolean(call && (ringing || pinned || hovered))

  useEffect(() => {
    return () => {
      if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current)
      if (enterTimer.current !== null) window.clearTimeout(enterTimer.current)
    }
  }, [])

  function handlePointerEnter() {
    if (leaveTimer.current !== null) {
      window.clearTimeout(leaveTimer.current)
      leaveTimer.current = null
    }
    if (hovered) return
    // Brief 110ms intent delay allows instant single-click on the quick End button while retracted
    enterTimer.current = window.setTimeout(() => {
      setHovered(true)
    }, 110)
  }

  function handlePointerLeave() {
    if (enterTimer.current !== null) {
      window.clearTimeout(enterTimer.current)
      enterTimer.current = null
    }
    if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current)
    leaveTimer.current = window.setTimeout(() => {
      setHovered(false)
    }, 320)
  }

  function toggleSpeakerOutput() {
    const next = !speakerMuted
    setSpeakerMuted(next)
    document.querySelectorAll('audio').forEach((el) => {
      el.muted = next
    })
  }

  const statusLine =
    call?.showClock
      ? call.clock
      : call?.phase === 'incoming'
        ? 'Incoming voice call'
        : call?.step ??
          (call?.phase === 'connecting'
            ? 'Connecting audio'
            : call?.phase === 'preparing'
              ? 'Preparing Arc escrow'
              : 'Ringing')

  const meterCols =
    call && call.meters.length >= 3
      ? 'grid-cols-3'
      : call && call.meters.length === 2
        ? 'grid-cols-2'
        : 'grid-cols-1'

  return (
    <AnimatePresence>
      {call && (
        /* Invisible proximity halo (p-5) around the pill so hovering near it expands smoothly */
        <motion.aside
          key="nomino-call-dock"
          aria-label="Live voice call"
          onMouseEnter={handlePointerEnter}
          onMouseLeave={handlePointerLeave}
          onFocusCapture={() => setHovered(true)}
          className="fixed bottom-1 right-1 z-40 p-5"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          transition={{ duration: 0.44, ease: SILK }}
        >
          <motion.div
            layout
            transition={{ duration: 0.44, ease: SILK }}
            className={`relative overflow-hidden border border-white/[0.12] bg-[#141923] text-white shadow-[0_24px_56px_-16px_rgba(20,25,35,0.68)] ${
              expanded
                ? 'w-[min(calc(100vw-2.5rem),368px)] rounded-[24px]'
                : 'w-[min(calc(100vw-2.5rem),288px)] rounded-[30px]'
            }`}
          >
            {/* Living Nomino-palette liquid background motion */}
            <NominoFluidBackdrop incoming={Boolean(ringing)} live={Boolean(isLive)} />

            {!expanded ? (
              /* RETRACTED STATE: Quiet Nomino Capsule Pill (hover around it to expand) */
              <motion.div
                key="retracted-pill"
                layout
                initial={{ opacity: 0.8 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.28, ease: SILK }}
                onClick={() => setPinned(true)}
                className="relative flex cursor-pointer items-center gap-3 p-2.5 pl-3 pr-2.5"
              >
                <div className="relative shrink-0">
                  <div className="rounded-full ring-1 ring-white/20">
                    <Avatar name={call.peer || '?'} src={call.peerAvatarUrl} size={36} />
                  </div>
                  <span
                    aria-hidden="true"
                    className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[#141923] ${
                      isLive || ringing ? 'bg-[#3fd6a6]' : 'bg-[#3b82f6]'
                    }`}
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium text-white">
                    {call.peer}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-[12px] font-normal tabular-nums text-white/70">
                    <span>{statusLine}</span>
                    <VoiceEqualizer active={Boolean(isLive)} compact />
                  </div>
                </div>

                <button
                  type="button"
                  aria-label="Hang up"
                  onClick={(e) => {
                    e.stopPropagation()
                    onHangup()
                  }}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#e53935] text-white transition-colors duration-150 hover:bg-[#c62828] active:scale-95"
                >
                  <PhoneOff size={16} strokeWidth={1.7} />
                </button>
              </motion.div>
            ) : (
              /* EXPANDED STATE: Unslopped WhatsApp Layout + Nomino Liquid Background Motion */
              <motion.div
                key="expanded-caller"
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.34, ease: SILK }}
                className="relative flex flex-col p-5"
              >
                {/* Top bar: Retract + WhatsApp E2EE label + Pin */}
                <div className="flex items-center justify-between gap-2">
                  {!ringing ? (
                    <button
                      type="button"
                      aria-label="Retract caller UI"
                      title="Retract to capsule"
                      onClick={() => {
                        setPinned(false)
                        setHovered(false)
                      }}
                      className="grid h-8 w-8 place-items-center rounded-full bg-white/[0.08] text-white/75 transition-colors duration-150 hover:bg-white/[0.16] hover:text-white active:scale-95"
                    >
                      <ChevronDown size={16} strokeWidth={1.7} />
                    </button>
                  ) : (
                    <span className="w-8" />
                  )}

                  <div className="inline-flex items-center gap-1.5 text-[12px] font-normal text-white/70">
                    <Lock size={13} strokeWidth={1.6} className="text-[#3fd6a6]" />
                    <span>End-to-end encrypted</span>
                  </div>

                  {!ringing ? (
                    <button
                      type="button"
                      aria-label={pinned ? 'Unpin caller panel' : 'Pin caller panel open'}
                      title={pinned ? 'Unpin (retract on mouse leave)' : 'Keep expanded'}
                      onClick={() => setPinned((v) => !v)}
                      className={`grid h-8 w-8 place-items-center rounded-full transition-colors duration-150 active:scale-95 ${
                        pinned
                          ? 'bg-white text-[#141923]'
                          : 'bg-white/[0.08] text-white/75 hover:bg-white/[0.16] hover:text-white'
                      }`}
                    >
                      {pinned ? <PinOff size={14} strokeWidth={1.7} /> : <Pin size={14} strokeWidth={1.7} />}
                    </button>
                  ) : (
                    <span className="w-8" />
                  )}
                </div>

                {/* Upper-Center WhatsApp Identity Block */}
                <div className="mt-4 text-center">
                  <h2 className="truncate text-[22px] font-semibold leading-tight tracking-[-0.02em] text-white">
                    {call.peer}
                  </h2>
                  {call.peerSub && (
                    <p className="mono mt-1 truncate text-[12px] font-normal text-white/60">
                      {call.peerSub}
                    </p>
                  )}
                  <div className="mt-2 inline-flex items-center justify-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        isLive || ringing ? 'bg-[#3fd6a6]' : 'bg-[#3b82f6]'
                      }`}
                    />
                    <span
                      className={`text-[14px] font-medium tabular-nums ${
                        call.showClock ? 'text-[#3fd6a6]' : 'text-white/80'
                      }`}
                    >
                      {statusLine}
                    </span>
                  </div>
                </div>

                {/* Center Stage: Clean Circular Avatar (NO concentric pulse rings!) + Acoustic Equalizer */}
                <div className="my-6 flex flex-col items-center justify-center">
                  <div className="rounded-full p-1 ring-1 ring-white/20">
                    <Avatar name={call.peer || '?'} src={call.peerAvatarUrl} size={88} />
                  </div>
                  <div className="mt-4 flex h-7 items-center justify-center">
                    <VoiceEqualizer active={Boolean(isLive || ringing)} />
                  </div>
                </div>

                {/* Compact Quiet Arc Telemetry Strip (Sentence case, tabular-nums) */}
                {call.meters.length > 0 && (
                  <div
                    className={`grid gap-2 rounded-[16px] border border-white/[0.09] bg-[#141923]/65 p-3 backdrop-blur-md ${meterCols}`}
                  >
                    {call.meters.map((m) => (
                      <div key={m.label} className="px-1 text-center">
                        <div className="text-[11px] font-normal text-white/55">{m.label}</div>
                        <div className="mt-0.5 truncate text-[13px] font-medium tabular-nums text-white">
                          {m.value}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {call.status && (
                  <p
                    role="status"
                    className={`mt-3 rounded-[12px] px-3 py-2 text-center text-[12px] leading-snug ${
                      call.status.alert
                        ? 'bg-[#fdf0d5] font-medium text-[#78350f]'
                        : 'border border-white/[0.08] bg-white/[0.06] text-white/80'
                    }`}
                  >
                    {call.status.text}
                  </p>
                )}
                {call.notice && (
                  <p
                    role="status"
                    className="mt-3 rounded-[12px] border border-white/[0.08] bg-white/[0.06] px-3 py-2 text-center text-[12px] leading-snug text-white/80"
                  >
                    {call.notice}
                  </p>
                )}
                {footer}

                {/* Floating WhatsApp Bottom Action Capsule (Nested 18px radius inside 24px card) */}
                <div className="mt-4 rounded-[18px] border border-white/[0.1] bg-[#141923]/75 px-4 py-3.5 backdrop-blur-xl">
                  {ringing ? (
                    <div className="flex items-center justify-around gap-4">
                      <div className="flex flex-col items-center gap-1.5">
                        <button
                          type="button"
                          aria-label="Decline"
                          onClick={onDecline}
                          className="grid h-[52px] w-[52px] place-items-center rounded-full bg-[#e53935] text-white transition-colors duration-150 hover:bg-[#c62828] active:scale-95"
                        >
                          <PhoneOff size={20} strokeWidth={1.7} />
                        </button>
                        <span className="text-[12px] font-normal text-white/75">Decline</span>
                      </div>

                      <div className="flex flex-col items-center gap-1.5">
                        <button
                          type="button"
                          aria-label="Answer"
                          onClick={onAccept}
                          className="grid h-[52px] w-[52px] place-items-center rounded-full bg-[#3fd6a6] text-[#141923] transition-colors duration-150 hover:bg-[#5ce0b5] active:scale-95"
                        >
                          <Phone size={20} strokeWidth={1.8} />
                        </button>
                        <span className="text-[12px] font-medium text-[#3fd6a6]">Accept</span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-around gap-3">
                      <div className="flex flex-col items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={speakerMuted ? 'Enable audio output' : 'Mute audio output'}
                          aria-pressed={!speakerMuted}
                          onClick={toggleSpeakerOutput}
                          className={`grid h-12 w-12 place-items-center rounded-full transition-colors duration-150 active:scale-95 ${
                            speakerMuted
                              ? 'bg-white text-[#141923]'
                              : 'bg-white/[0.1] text-white hover:bg-white/[0.18]'
                          }`}
                        >
                          {speakerMuted ? (
                            <VolumeX size={18} strokeWidth={1.7} />
                          ) : (
                            <Volume2 size={18} strokeWidth={1.7} />
                          )}
                        </button>
                        <span className="text-[11.5px] font-normal text-white/65">
                          {speakerMuted ? 'Muted out' : 'Speaker'}
                        </span>
                      </div>

                      <div className="flex flex-col items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={call.muted ? 'Unmute' : 'Mute'}
                          aria-pressed={call.muted}
                          onClick={onMute}
                          className={`grid h-12 w-12 place-items-center rounded-full transition-colors duration-150 active:scale-95 ${
                            call.muted
                              ? 'bg-white text-[#141923]'
                              : 'bg-white/[0.1] text-white hover:bg-white/[0.18]'
                          }`}
                        >
                          {call.muted ? (
                            <MicOff size={18} strokeWidth={1.7} />
                          ) : (
                            <Mic size={18} strokeWidth={1.7} />
                          )}
                        </button>
                        <span className="text-[11.5px] font-normal text-white/65">
                          {call.muted ? 'Unmute' : 'Mute'}
                        </span>
                      </div>

                      <div className="flex flex-col items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={call.phase === 'in-call' ? 'Hang up' : 'Cancel the call'}
                          onClick={onHangup}
                          className="grid h-12 w-12 place-items-center rounded-full bg-[#e53935] text-white transition-colors duration-150 hover:bg-[#c62828] active:scale-95"
                        >
                          <PhoneOff size={18} strokeWidth={1.7} />
                        </button>
                        <span className="text-[11.5px] font-normal text-white/75">
                          {call.phase === 'in-call' ? 'End' : 'Cancel'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </motion.div>
        </motion.aside>
      )}
    </AnimatePresence>
  )
}
