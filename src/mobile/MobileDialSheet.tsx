import { useEffect, useState } from 'react'
import { dialTarget, formatId } from '@shared/nomino-id'
import { api } from '@/lib/api'
import { Avatar, BG, Icon, IconButton, Pill, PrimaryButton, Screen } from '@/ui/kit'
import { labelTarget } from '@/web/workspace-format'
import type { Contact, UserLookup } from '@/web/workspace-types'

export function MobileDialSheet({
  initial,
  contacts,
  rateConfirmed,
  balanceUsdc,
  walletAddress,
  onOpenAccount,
  onCall,
  onClose,
}: {
  initial: string
  contacts: Contact[]
  rateConfirmed: boolean
  balanceUsdc: number | null
  walletAddress?: string
  onOpenAccount: () => void
  onCall: (target: string) => Promise<void>
  onClose: () => void
}) {
  const [value, setValue] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [lookupRecord, setLookupRecord] = useState<{ target: string; data: UserLookup | null } | null>(null)
  const trimmed = value.trim()
  const target =
    dialTarget(trimmed) ??
    (/^[a-z0-9_]{3,20}$/i.test(trimmed) ? dialTarget(`@${trimmed}`) : null)

  useEffect(() => {
    if (!target) return
    let cancelled = false
    const timer = setTimeout(() => {
      void api<UserLookup>(`/web/lookup/${encodeURIComponent(target)}`)
        .then((res) => {
          if (!cancelled) setLookupRecord({ target, data: res })
        })
        .catch(() => {
          if (!cancelled) setLookupRecord({ target, data: null })
        })
    }, 260)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [target])

  const lookup = target && lookupRecord?.target === target ? lookupRecord.data : null
  const lookupState: 'idle' | 'loading' | 'done' = !target
    ? 'idle'
    : lookupRecord?.target === target
      ? lookupRecord.data !== null
        ? 'done'
        : 'idle'
      : 'loading'

  const notAvailable = lookupState === 'done' && lookup !== null && !lookup.exists
  const isSelf = lookupState === 'done' && Boolean(lookup?.isSelf)
  const isFreeContact = Boolean(lookup?.isContact)
  const needsUsdcFunding = Boolean(target && lookup?.exists && !isSelf && !isFreeContact && balanceUsdc !== null && balanceUsdc <= 0)
  const canDial = Boolean(target && !busy && rateConfirmed && !notAvailable && !isSelf && lookupState !== 'loading')

  function openFaucet() {
    if (walletAddress && navigator.clipboard) {
      void navigator.clipboard.writeText(walletAddress).catch(() => {})
    }
    window.open('https://faucet.circle.com', '_blank', 'noopener,noreferrer')
  }

  async function start(dest: string) {
    if (!dest || busy) return
    if (needsUsdcFunding) {
      openFaucet()
      return
    }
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
            placeholder="Search for ID or @"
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
            <p className="mt-2 text-[13px] text-mute">Enter a 12-digit Nomino ID or an @handle.</p>
          )}
          {target && lookupState === 'loading' && (
            <div className="mt-3 flex items-center gap-2.5 rounded-card bg-canvas px-4 py-3 text-[13px] text-mute">
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-brand border-t-transparent" />
              Checking Nomino directory…
            </div>
          )}
          {target && notAvailable && (
            <div className="mt-3 rounded-card bg-badSoft px-4 py-3 text-[13px] font-medium text-bad">
              User not available. No Nomino account matches {labelTarget(target)}.
            </div>
          )}
          {target && isSelf && (
            <div className="mt-3 rounded-card bg-canvas px-4 py-3 text-[13px] text-mute">
              That is your own Nomino account.
            </div>
          )}
          {target && lookup?.exists && !isSelf && (
            <div className="mt-3 flex items-center gap-3 rounded-card bg-canvas p-3.5">
              <div className="relative">
                <Avatar
                  name={lookup.displayName || (lookup.handle ? `@${lookup.handle}` : formatId(lookup.nominoId ?? target))}
                  src={lookup.avatarUrl}
                  size={42}
                />
                {lookup.online && (
                  <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-canvas bg-[#10b981]" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold">
                  {lookup.displayName || (lookup.handle ? `@${lookup.handle}` : formatId(lookup.nominoId ?? target))}
                </div>
                <div className="truncate text-[12px] text-mute">
                  {lookup.online ? 'Online now' : 'Offline'} · {lookup.isContact ? 'Free contact' : 'Per-second USDC'}
                </div>
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className="mt-2 text-sm text-bad">
              {error}
            </p>
          )}
        </form>

        <div className="mt-5 rounded-card bg-canvas p-4">
          <div className="flex items-center gap-2">
            <Pill tone="good">Direct P2P Calls</Pill>
            <Pill tone="neutral">Arc Testnet</Pill>
          </div>
          <p className="mt-2.5 text-[13px] leading-relaxed text-body">
            {needsUsdcFunding
              ? 'Fund Arc Testnet USDC to call users outside your saved contacts. Tap below to copy your wallet address and open Circle Faucet.'
              : 'Saved contacts connect free. Unsaved Nomino users connect with the same peer-to-peer audio once your wallet has Arc Testnet USDC.'}
          </p>
          {needsUsdcFunding && (
            <button
              type="button"
              onClick={openFaucet}
              className="mt-3 rounded-full bg-brand px-4 py-2 text-xs font-semibold text-white"
            >
              Fund USDC at Circle Faucet
            </button>
          )}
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
                      <div className="relative">
                        <Avatar name={label} src={c.avatarUrl} size={40} />
                        {c.online && (
                          <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-canvas bg-[#10b981]" />
                        )}
                      </div>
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
        <PrimaryButton disabled={!canDial} onClick={() => target && canDial && void start(lookup?.nominoId ?? target)}>
          {busy
            ? 'Calling…'
            : notAvailable
              ? 'User not available'
              : needsUsdcFunding
                ? 'Fund USDC (Circle Faucet)'
                : 'Start voice call'}
        </PrimaryButton>
      </div>
    </Screen>
  )
}
