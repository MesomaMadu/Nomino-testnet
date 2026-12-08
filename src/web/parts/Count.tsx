import { useEffect, useRef } from 'react'
import { animate, useReducedMotion } from 'framer-motion'
import { EASE } from '@/ui/motion'

/** A number that counts up to its value when it appears and glides to a new value when it changes. */
export function Count({ value, decimals = 2, className }: { value: number; decimals?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const from = useRef(0)
  const reduce = useReducedMotion()
  useEffect(() => {
    const node = ref.current
    if (!node) return
    if (reduce) {
      node.textContent = value.toFixed(decimals)
      from.current = value
      return
    }
    const controls = animate(from.current, value, {
      duration: 1.1,
      ease: EASE,
      onUpdate: (v) => {
        node.textContent = v.toFixed(decimals)
        from.current = v
      },
    })
    return () => controls.stop()
  }, [value, decimals, reduce])
  return (
    <span ref={ref} className={`tabular-nums ${className ?? ''}`}>
      {value.toFixed(decimals)}
    </span>
  )
}
