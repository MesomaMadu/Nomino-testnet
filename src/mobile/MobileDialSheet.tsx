import { useState } from 'react'
import { dialTarget } from '@shared/nomino-id'
import { Avatar, BG, Icon, IconButton, Pill, PrimaryButton, Screen } from '@/ui/kit'
import { labelTarget } from '@/web/workspace-format'
import type { Contact } from '@/web/workspace-types'

export function MobileDialSheet({
  initial,
  contacts,
  rateConfirmed,
  onOpenAccount,
  onCall,
  onClose,
}: {
  initial: string
  contacts: Contact[]
  rateConfirmed: boolean
  onOpenAccount: () => void
  onCall: (target: string) => Promise<void>
  onClose: () => void
}) {
  const [value, setValue] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const target = dialTarget(value)

  async function start(dest: string) {
    if (!dest || busy) return
    setBusy(true)
    setError('')
    try {
      await onCall(dest)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Call could not start.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen bg={BG.white}>
      <div className="px-5 pb-36 pt-7">
        <div className="flex items-center justify-between">
          <span className="text-[26px] font-bold tracking-[-0.03em]">New call</span>
          <IconButton label="Close" onClick={onClose} soft>
            <Icon name="close" size={22} />
          </IconButton>
        </div>

        {!rateConfirmed && (
          <div className="mt-5 rounded-card bg-[#fff7ed] p-4 text-sm text-[#9a3412]">
            <p className="font-semibold">Confirm your rate first</p>
            <p className="mt-1 text-[13px]">Open Account to confirm your incoming rate before placing or taking calls.</p>
            <button
              type="button"
              onClick={() => {
                onClose()
                onOpenAccount()
              }}
              className="mt-3 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-white"
            >
              Open Account
            </button>
          </div>
        )}

        <form
          className="mt-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (target) void start(target)
          }}
        >
          <label htmlFor="mobile-dial" className="mb-2 block text-[13px] font-medium text-body">
            Nomino ID or @handle
          </label>
          <input
            id="mobile-dial"
            autoFocus
            className="field"
            placeholder="XXXX-XXXX-XXXX or @handle"
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              setError('')
            }}
            spellCheck={false}
            autoCapitalize="none"
            autoComplete="off"
          />
          {value && !target && (
            <p className="mt-2 text-[13px] text-mute">Enter a full 12-character Nomino ID or an @handle.</p>
          )}
          {error && (
            <p role="alert" className="mt-2 text-sm text-bad">
              {error}
            </p>
          )}
        </form>

        <div className="mt-5 rounded-card bg-canvas p-4">
          <div className="flex items-center gap-2">
            <Pill tone="good">Free contact calls</Pill>
            <Pill tone="neutral">Testnet</Pill>
          </div>
          <p className="mt-2.5 text-[13px] leading-relaxed text-body">
            Ask the other person (for example, your desktop account) to add your Nomino ID or handle in Contacts and keep Nomino open. Paid calls are awaiting testnet verification.
          </p>
        </div>

        {contacts.length > 0 && (
          <div className="mt-6">
            <h2 className="mb-3 text-[15px] font-semibold">Saved contacts</h2>
            <ul className="flex flex-col gap-2.5">
              {contacts.map((c) => {
                const label = c.displayName || labelTarget(c.nominoId)
                const sub = c.handle ? `@${c.handle}` : labelTarget(c.nominoId)
                return (
                  <li key={c.nominoId}>
                    <button
                      type="button"
                      disabled={busy || !rateConfirmed}
                      onClick={() => void start(c.nominoId)}
                      className="flex w-full items-center gap-3 rounded-card bg-canvas p-3.5 text-left transition active:scale-[0.98] disabled:opacity-50"
                    >
                      <Avatar name={label} size={40} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[15px] font-semibold">{label}</div>
                        <div className="truncate text-[13px] text-mute">{sub}</div>
                      </div>
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-brand shadow-sm">
                        <Icon name="phone" size={18} />
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-[430px] gap-3 bg-gradient-to-t from-white from-70% to-white/0 px-5 pb-7 pt-6">
        <PrimaryButton disabled={!target || busy || !rateConfirmed} onClick={() => target && void start(target)}>
          {busy ? 'Calling…' : 'Start voice call'}
        </PrimaryButton>
      </div>
    </Screen>
  )
}
