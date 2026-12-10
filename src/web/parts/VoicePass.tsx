import { motion } from 'framer-motion'
import { Check, Copy } from 'lucide-react'
import { SILK } from '@/ui/motion'

export interface VoicePassProps {
  nominoId?: string
  handle?: string
  rateLabel?: string
  copied?: boolean
  onCopy?: () => void
}

function formatPassId(raw?: string): string {
  if (!raw) return '0000  0000  0000'
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 12) return `${digits.slice(0, 4)}  ${digits.slice(4, 8)}  ${digits.slice(8, 12)}`
  return raw.replace(/-/g, '  ')
}

function extractRateValue(rateLabel?: string): string {
  if (!rateLabel) return '$0.00006/min'
  const match = rateLabel.match(/\$[0-9.,]+\/min/)
  return match ? match[0] : rateLabel
}

/**
 * Unslopped Nomino Voice Pass — architectural anodized-slate acoustic instrument card.
 * Driven strictly by the 3-layer design-system tokens in src/ui/design-tokens.css.
 */
export function VoicePass({ nominoId, handle, rateLabel, copied = false, onCopy }: VoicePassProps) {
  const cleanHandle = handle ? `@${handle.replace(/^@/, '')}` : 'Your voice pass'
  const displayId = formatPassId(nominoId)
  const displayRate = extractRateValue(rateLabel)
  const clickable = Boolean(nominoId && onCopy)

  return (
    <motion.section
      aria-label="Nomino Voice Pass"
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.72, delay: 0.16, ease: SILK }}
      onClick={clickable ? onCopy : undefined}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onKeyDown={(e) => {
        if (clickable && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          onCopy?.()
        }
      }}
      style={{
        background: 'var(--vp-bg)',
        borderColor: 'var(--vp-border)',
        borderRadius: 'var(--vp-radius)',
        padding: 'var(--vp-padding-y) var(--vp-padding-x)',
        color: 'var(--vp-fg)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08), 0 14px 34px -22px rgba(17,21,30,0.6)',
      }}
      className={`relative flex min-h-[224px] flex-col justify-between overflow-hidden border transition-[border-color,transform] duration-200 ${
        clickable ? 'cursor-pointer hover:border-white/20 active:scale-[0.99]' : ''
      }`}
    >
      {/* Top Row: Nomino 5-bar acoustic mark + sentence-case title | Copy ID status pill */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <rect x="2" y="8" width="2" height="4" rx="1" fill="#ffffff" fillOpacity="0.62" />
            <rect x="5.5" y="5" width="2" height="10" rx="1" fill="#ffffff" fillOpacity="0.88" />
            <rect x="9" y="2.5" width="2" height="15" rx="1" fill="var(--vp-accent)" />
            <rect x="12.5" y="5" width="2" height="10" rx="1" fill="#ffffff" fillOpacity="0.88" />
            <rect x="16" y="8" width="2" height="4" rx="1" fill="#ffffff" fillOpacity="0.62" />
          </svg>
          <span className="text-[13px] font-medium" style={{ color: 'var(--vp-fg-secondary)' }}>
            Voice pass
          </span>
        </div>

        <span
          style={{
            background: copied ? 'var(--vp-pill-copied-bg)' : 'var(--vp-pill-bg)',
            borderColor: copied ? 'var(--vp-pill-copied-border)' : 'var(--vp-pill-border)',
            color: copied ? 'var(--vp-accent)' : 'var(--vp-fg-secondary)',
          }}
          className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors duration-200"
        >
          {copied ? (
            <>
              <Check size={12} strokeWidth={2.2} />
              ID copied
            </>
          ) : (
            <>
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--vp-accent)' }} />
              Copy ID
              <Copy size={11.5} strokeWidth={1.8} />
            </>
          )}
        </span>
      </div>

      {/* Middle Focal Band: Crisp 12-digit monospace Nomino ID + precision acoustic frequency scale */}
      <div className="my-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11.5px] font-normal" style={{ color: 'var(--vp-fg-muted)' }}>
            Nomino ID
          </div>
          <div className="mono mt-1.5 text-[20px] font-medium leading-none tracking-[0.04em] tabular-nums sm:text-[21px]">
            {displayId}
          </div>
        </div>

        <svg width="38" height="28" viewBox="0 0 40 28" fill="none" aria-hidden="true" className="shrink-0">
          <rect x="1" y="10" width="1.5" height="8" rx="0.75" fill="#ffffff" fillOpacity="0.16" />
          <rect x="7" y="6" width="1.5" height="16" rx="0.75" fill="#ffffff" fillOpacity="0.22" />
          <rect x="13" y="9" width="1.5" height="10" rx="0.75" fill="#ffffff" fillOpacity="0.18" />
          <rect x="19" y="2" width="1.5" height="24" rx="0.75" fill="var(--vp-accent)" fillOpacity="0.88" />
          <rect x="25" y="7" width="1.5" height="14" rx="0.75" fill="#ffffff" fillOpacity="0.22" />
          <rect x="31" y="11" width="1.5" height="6" rx="0.75" fill="#ffffff" fillOpacity="0.16" />
          <rect x="37" y="9" width="1.5" height="10" rx="0.75" fill="#ffffff" fillOpacity="0.14" />
        </svg>
      </div>

      {/* Bottom Telemetry Row separated by 1px hairline */}
      <div className="flex flex-col gap-3">
        <div className="h-px w-full" style={{ background: 'var(--vp-divider)' }} />
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-[14px] font-semibold leading-tight" style={{ color: 'var(--vp-fg)' }}>
              {cleanHandle}
            </div>
            <div className="mt-0.5 text-[11.5px]" style={{ color: 'var(--vp-fg-muted)' }}>
              Arc Testnet · Free for contacts
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="mono text-[13px] font-medium leading-tight tabular-nums" style={{ color: 'var(--vp-fg)' }}>
              {displayRate}
            </div>
            <div className="mt-0.5 text-[11.5px]" style={{ color: 'var(--vp-fg-muted)' }}>
              Per-second rate
            </div>
          </div>
        </div>
      </div>
    </motion.section>
  )
}
