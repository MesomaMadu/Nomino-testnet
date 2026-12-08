import { useId, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { EASE } from '@/ui/motion'

/**
 * A smooth running-total chart: the line draws itself in, a dot and a dark tooltip follow the pointer (and rest on the
 * latest point), as in the reference. Pure SVG, no chart library.
 */

const W = 600
const H = 180
const TOP = 34
const BOTTOM = 14

function smooth(points: [number, number][]): string {
  if (points.length < 2) return ''
  // Catmull-Rom to Bézier: a gentle curve through every point.
  let d = `M${points[0][0]},${points[0][1]}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[i + 2] ?? p2
    const c1x = p1[0] + (p2[0] - p0[0]) / 6
    const c1y = p1[1] + (p2[1] - p0[1]) / 6
    const c2x = p2[0] - (p3[0] - p1[0]) / 6
    const c2y = p2[1] - (p3[1] - p1[1]) / 6
    d += ` C${c1x},${c1y} ${c2x},${c2y} ${p2[0]},${p2[1]}`
  }
  return d
}

export function AreaChart({ values, labels, unit, color = '#3b82f6' }: { values: number[]; labels: string[]; unit: string; color?: string }) {
  const gradId = useId()
  const clipId = useId()
  const [hover, setHover] = useState<number | null>(null)
  const n = values.length
  const active = hover ?? n - 1

  const { pts, line, area } = useMemo(() => {
    const max = Math.max(...values, 0.0001)
    const pts: [number, number][] = values.map((v, i) => [n === 1 ? W / 2 : (i / (n - 1)) * W, H - BOTTOM - (v / max) * (H - TOP - BOTTOM)])
    const line = smooth(pts)
    return { pts, line, area: line ? `${line} L${W},${H} L0,${H} Z` : '' }
  }, [values, n])

  if (n < 2) return null
  const [px, py] = pts[active]
  const left = (px / W) * 100
  const top = (py / H) * 100

  return (
    <div
      className="relative h-full min-h-[150px] w-full cursor-crosshair select-none"
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        setHover(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1)))))
      }}
      onMouseLeave={() => setHover(null)}
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
          {/* The chart is revealed left to right, as if drawn. */}
          <clipPath id={clipId}>
            <motion.rect x="-4" y="-20" height={H + 40} initial={{ width: 0 }} animate={{ width: W + 8 }} transition={{ duration: 1.1, ease: EASE }} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>
          <path d={area} fill={`url(#${gradId})`} />
          <path d={line} fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </g>
      </svg>
      <motion.span
        aria-hidden="true"
        className="absolute top-0 bottom-0 w-px border-l border-dashed"
        style={{ borderColor: `${color}66` }}
        animate={{ left: `${left}%` }}
        transition={{ type: 'spring', stiffness: 400, damping: 36 }}
      />
      <motion.span
        aria-hidden="true"
        className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white shadow-[0_2px_8px_rgba(30,50,90,0.35)]"
        style={{ background: color }}
        animate={{ left: `${left}%`, top: `${top}%` }}
        transition={{ type: 'spring', stiffness: 400, damping: 36 }}
      />
      <motion.div
        aria-live="polite"
        className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#15171c] px-3 py-1.5 text-center text-[13px] font-semibold text-white shadow-lg"
        animate={{ left: `${Math.min(88, Math.max(12, left))}%`, top: `calc(${top}% - 44px)` }}
        transition={{ type: 'spring', stiffness: 400, damping: 36 }}
      >
        {values[active].toFixed(2)} {unit}
        <span className="block text-[11px] font-normal text-white/60">{labels[active]}</span>
      </motion.div>
    </div>
  )
}
