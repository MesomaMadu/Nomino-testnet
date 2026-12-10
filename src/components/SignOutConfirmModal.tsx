import { useEffect } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { LogOut, X } from 'lucide-react'
import { SILK } from '@/ui/motion'

export interface SignOutConfirmModalProps {
  open: boolean
  busy?: boolean
  onCancel: () => void
  onConfirm: () => void
}

export function SignOutConfirmModal({ open, busy = false, onCancel, onConfirm }: SignOutConfirmModalProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, busy, onCancel])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 grid place-items-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35, ease: SILK }}
        >
          <button
            type="button"
            aria-label="Cancel sign out"
            disabled={busy}
            className="absolute inset-0 cursor-default bg-[#0e1626]/45 backdrop-blur-sm"
            onClick={onCancel}
          />
          <motion.section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="signout-confirm-title"
            aria-describedby="signout-confirm-desc"
            className="relative w-full max-w-[390px] overflow-hidden rounded-[28px] border border-hair bg-white p-6 shadow-[0_32px_90px_-24px_rgba(10,20,50,0.45)]"
            initial={{ opacity: 0, y: 22, scale: 1.03 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.97 }}
            transition={{ duration: 0.56, ease: SILK }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-badSoft text-bad">
                <LogOut size={21} strokeWidth={1.8} />
              </div>
              <button
                type="button"
                aria-label="Close"
                disabled={busy}
                onClick={onCancel}
                className="grid h-9 w-9 place-items-center rounded-full bg-canvas text-ink transition hover:bg-chip disabled:opacity-45"
              >
                <X size={18} />
              </button>
            </div>

            <h2 id="signout-confirm-title" className="mt-4 text-[20px] font-semibold tracking-[-0.02em] text-ink">
              Are you sure you want to sign out?
            </h2>
            <p id="signout-confirm-desc" className="mt-1.5 text-[13.5px] leading-relaxed text-mute">
              You will stop receiving incoming Nomino calls on this device until you sign back in.
            </p>

            <div className="mt-6 flex gap-2.5">
              <motion.button
                type="button"
                disabled={busy}
                whileTap={{ scale: 0.97 }}
                onClick={onCancel}
                className="h-12 flex-1 rounded-full border border-hair bg-canvas text-[14px] font-semibold text-ink transition-colors hover:bg-chip disabled:opacity-45"
              >
                Cancel
              </motion.button>
              <motion.button
                type="button"
                disabled={busy}
                whileTap={{ scale: 0.97 }}
                onClick={onConfirm}
                className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-bad text-[14px] font-semibold text-white transition-colors hover:bg-[#991b1b] disabled:opacity-55"
              >
                <LogOut size={15} strokeWidth={2} />
                {busy ? 'Signing out…' : 'Yes, sign out'}
              </motion.button>
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
