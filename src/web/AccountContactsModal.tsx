import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Camera, Check, Copy, Phone, Search, Trash2, UserRoundPlus, X } from 'lucide-react'
import { toast } from 'sonner'
import { CALL } from '@shared/config/call'
import { dialTarget, formatId } from '@shared/nomino-id'
import { useProfilePhoto } from '@/components/ProfilePhotoModal'
import { api } from '@/lib/api'
import { shortAddr } from '@/lib/format'
import { SILK } from '@/ui/motion'
import { labelTarget } from './workspace-format'
import type { Account, Contact, UserLookup } from './workspace-types'

function bioKey(nominoId: string) {
  return `nomino:profile-bio:${nominoId}`
}

function initialsFor(name: string): string {
  const clean = name.replace(/^@/, '').trim()
  if (!clean) return 'NM'
  const parts = clean.split(/[\s._-]+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return clean.slice(0, 2).toUpperCase()
}

export interface AccountContactsModalProps {
  open: boolean
  account: Account
  contacts: Contact[]
  onClose: () => void
  onOpenPhoto: () => void
  onSaveProfile?: (p: { handle: string; displayName: string; ratePerSecond: string }) => void | Promise<void>
  onAddContact?: (target: string) => void | Promise<void>
  onRemoveContact?: (target: string) => void | Promise<void>
  onCall: (target: string) => void
}

export function AccountContactsModal({
  open,
  account,
  contacts,
  onClose,
  onOpenPhoto,
  onSaveProfile,
  onAddContact,
  onRemoveContact,
  onCall,
}: AccountContactsModalProps) {
  const { photo } = useProfilePhoto(account.handle ?? '', account.avatarUrl)
  const [displayName, setDisplayName] = useState(account.displayName ?? '')
  const [bio, setBio] = useState(() => {
    try {
      return localStorage.getItem(bioKey(account.nominoId)) ?? ''
    } catch {
      return ''
    }
  })
  const [savingProfile, setSavingProfile] = useState(false)
  const [copiedId, setCopiedId] = useState(false)
  const [copiedWallet, setCopiedWallet] = useState(false)

  // Live contact lookup state (keyed by trimmed query so no setState inside effect body)
  const [query, setQuery] = useState('')
  const [lookupRec, setLookupRec] = useState<{ q: string; loading: boolean; data: UserLookup | null }>({
    q: '',
    loading: false,
    data: null,
  })
  const [contactBusy, setContactBusy] = useState(false)

  const trimmed = query.trim()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useEffect(() => {
    if (!open || trimmed.length < 3) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      setLookupRec({ q: trimmed, loading: true, data: null })
      void api<UserLookup>(`/web/lookup/${encodeURIComponent(trimmed)}`)
        .then((data) => {
          if (!cancelled) setLookupRec({ q: trimmed, loading: false, data })
        })
        .catch(() => {
          if (!cancelled) setLookupRec({ q: trimmed, loading: false, data: { exists: false } })
        })
    }, 320)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [open, trimmed])

  const activeLookup = trimmed.length >= 3 && lookupRec.q === trimmed ? lookupRec : null
  const foundUser = activeLookup && !activeLookup.loading && activeLookup.data?.exists ? activeLookup.data : null
  const alreadySavedByMe = Boolean(
    foundUser?.nominoId && contacts.some((c) => c.nominoId.toLowerCase() === foundUser.nominoId!.toLowerCase()),
  )
  const notAvailable = activeLookup && !activeLookup.loading && activeLookup.data && !activeLookup.data.exists
  const canAdd = !contactBusy && ((!!foundUser && !foundUser.isSelf && !alreadySavedByMe) || (!activeLookup && !!dialTarget(trimmed)))

  const formattedId = formatId(account.nominoId)
  const handleLabel = account.handle ? `@${account.handle}` : formattedId

  async function copyText(text: string, which: 'id' | 'wallet') {
    try {
      await navigator.clipboard.writeText(text)
      if (which === 'id') {
        setCopiedId(true)
        setTimeout(() => setCopiedId(false), 1800)
      } else {
        setCopiedWallet(true)
        setTimeout(() => setCopiedWallet(false), 1800)
      }
      toast.success(which === 'id' ? 'Nomino ID copied.' : 'Wallet address copied.')
    } catch {
      toast.error('Could not copy to clipboard.')
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault()
    setSavingProfile(true)
    try {
      try {
        localStorage.setItem(bioKey(account.nominoId), bio.trim())
      } catch {
        // ignore storage quota errors
      }
      if (onSaveProfile) {
        await onSaveProfile({
          handle: account.handle ?? '',
          displayName: displayName.trim(),
          ratePerSecond: account.ratePerSecond ?? String(CALL.DEFAULT_RATE_PER_SECOND),
        })
      }
      toast.success('Profile updated.')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update profile.')
    } finally {
      setSavingProfile(false)
    }
  }

  async function handleAddContact(e: React.FormEvent) {
    e.preventDefault()
    const dest = foundUser?.nominoId ?? dialTarget(trimmed)
    if (!dest || !onAddContact) return
    setContactBusy(true)
    try {
      await onAddContact(dest)
      setQuery('')
      setLookupRec({ q: '', loading: false, data: null })
      toast.success('Contact saved.')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save contact.')
    } finally {
      setContactBusy(false)
    }
  }

  async function handleRemoveContact(nominoId: string) {
    if (!onRemoveContact) return
    setContactBusy(true)
    try {
      await onRemoveContact(nominoId)
      toast.success('Contact removed.')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove contact.')
    } finally {
      setContactBusy(false)
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 grid place-items-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
        >
          <button
            type="button"
            aria-label="Close"
            className="absolute inset-0 cursor-default bg-[#0e1626]/45 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-label="Account and Contacts"
            className="relative flex max-h-[88dvh] w-full max-w-[540px] flex-col overflow-hidden rounded-[28px] border border-hair bg-white shadow-[0_32px_90px_-24px_rgba(10,20,50,0.45)]"
            initial={{ opacity: 0, y: 24, scale: 1.03 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ duration: 0.5, ease: SILK }}
          >
            {/* Header */}
            <div className="flex shrink-0 items-center justify-between border-b border-hair px-6 py-4">
              <div>
                <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">Account &amp; Contacts</h2>
                <p className="text-[12.5px] text-mute">Your Nomino profile, ID, and saved free-call contacts</p>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={onClose}
                className="grid h-9 w-9 place-items-center rounded-full bg-canvas text-ink transition hover:bg-chip"
              >
                <X size={18} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
              {/* 1. User Account Details, Number/ID, Profile & Bio */}
              <div className="rounded-[22px] border border-[#e4e7ee] bg-canvas p-5">
                <div className="flex items-center gap-4">
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={onOpenPhoto}
                      title="Change profile photo"
                      className="grid h-16 w-16 place-items-center overflow-hidden rounded-full bg-ink text-[18px] font-semibold text-white transition hover:opacity-90"
                    >
                      {photo ? (
                        <img src={photo} alt="Profile" className="h-full w-full object-cover" />
                      ) : (
                        initialsFor(account.displayName || account.handle || account.nominoId)
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={onOpenPhoto}
                      aria-label="Update profile photo"
                      className="absolute -bottom-0.5 -right-0.5 grid h-6 w-6 place-items-center rounded-full border-2 border-canvas bg-white text-ink shadow-sm transition hover:bg-brand hover:text-white"
                    >
                      <Camera size={11} strokeWidth={2.2} />
                    </button>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[17px] font-semibold text-ink">
                        {account.displayName || handleLabel}
                      </span>
                      <span
                        title="Active"
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-[#10b981]"
                      />
                    </div>
                    <p className="text-[13px] font-medium text-brand">{handleLabel}</p>
                    <button
                      type="button"
                      onClick={onOpenPhoto}
                      className="mt-1 text-[12px] font-medium text-mute underline-offset-2 hover:text-ink hover:underline"
                    >
                      Update profile photo
                    </button>
                  </div>
                </div>

                {/* Nomino Number / ID + Wallet */}
                <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#e4e7ee] bg-white px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-mute">Nomino ID / Number</div>
                      <div className="mono truncate text-[13.5px] font-semibold text-ink">{formattedId}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyText(account.nominoId, 'id')}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-brand transition hover:bg-brandSoft"
                      aria-label="Copy Nomino ID"
                    >
                      {copiedId ? <Check size={15} className="text-good" /> : <Copy size={15} />}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#e4e7ee] bg-white px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-mute">Wallet Address</div>
                      <div className="mono truncate text-[13px] font-medium text-ink">
                        {account.address ? shortAddr(account.address) : 'Not linked'}
                      </div>
                    </div>
                    {account.address && (
                      <button
                        type="button"
                        onClick={() => void copyText(account.address!, 'wallet')}
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-brand transition hover:bg-brandSoft"
                        aria-label="Copy wallet address"
                      >
                        {copiedWallet ? <Check size={15} className="text-good" /> : <Copy size={15} />}
                      </button>
                    )}
                  </div>
                </div>

                {/* Profile Name & Bio Form */}
                <form onSubmit={(e) => void handleSaveProfile(e)} className="mt-4 space-y-3">
                  <div>
                    <label htmlFor="acct-display-name" className="block text-[12px] font-semibold text-ink">
                      Display name
                    </label>
                    <input
                      id="acct-display-name"
                      type="text"
                      maxLength={40}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Your name"
                      className="mt-1 h-10 w-full rounded-xl border border-[#e4e7ee] bg-white px-3.5 text-[13.5px] text-ink outline-none transition focus:border-brand"
                    />
                  </div>
                  <div>
                    <label htmlFor="acct-bio" className="block text-[12px] font-semibold text-ink">
                      Bio
                    </label>
                    <textarea
                      id="acct-bio"
                      rows={2}
                      maxLength={140}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Add a short bio about yourself…"
                      className="mt-1 w-full resize-none rounded-xl border border-[#e4e7ee] bg-white px-3.5 py-2 text-[13.5px] text-ink outline-none transition focus:border-brand"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="h-9 rounded-full bg-ink px-5 text-[13px] font-semibold text-white transition hover:bg-inkHover active:scale-[0.97] disabled:opacity-45"
                    >
                      {savingProfile ? 'Saving…' : 'Save profile'}
                    </button>
                  </div>
                </form>
              </div>

              {/* 2. Saved Contacts & Add Contact Section */}
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-[16px] font-semibold text-ink">Saved Contacts</h3>
                    <p className="text-[12px] text-mute">Saved contacts can call you for free.</p>
                  </div>
                  <span className="rounded-full bg-goodSoft px-2.5 py-0.5 text-[11.5px] font-semibold text-good">
                    {contacts.length} saved
                  </span>
                </div>

                {/* Add Contact Form with Live DB Lookup */}
                {onAddContact && (
                  <form onSubmit={(e) => void handleAddContact(e)} className="space-y-2.5">
                    <div className="flex items-center gap-2">
                      <div className="flex h-11 flex-1 items-center gap-2 rounded-2xl border border-[#e4e7ee] bg-canvas px-3.5 transition focus-within:border-brand focus-within:bg-white">
                        <Search size={16} className="shrink-0 text-mute" />
                        <input
                          type="text"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          placeholder="Search for ID or @"
                          aria-label="Search for ID or @"
                          className="w-full min-w-0 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-mute"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={!canAdd}
                        className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-ink px-4 text-[13px] font-semibold text-white transition hover:bg-inkHover active:scale-[0.97] disabled:opacity-45"
                      >
                        <UserRoundPlus size={15} />
                        Add
                      </button>
                    </div>

                    {activeLookup?.loading && (
                      <div className="rounded-xl bg-canvas px-3.5 py-2.5 text-[12.5px] text-mute">
                        Checking Nomino directory…
                      </div>
                    )}

                    {notAvailable && (
                      <div className="rounded-xl border border-bad/25 bg-badSoft px-3.5 py-2.5 text-[12.5px] font-medium text-bad">
                        User not available — no Nomino account matches &ldquo;{trimmed}&rdquo;.
                      </div>
                    )}

                    {foundUser && (
                      <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#e4e7ee] bg-canvas px-3.5 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brandSoft text-[12px] font-semibold text-brand">
                            {foundUser.avatarUrl ? (
                              <img
                                src={foundUser.avatarUrl}
                                alt={foundUser.displayName || foundUser.handle || ''}
                                className="h-full w-full rounded-full object-cover"
                              />
                            ) : (
                              initialsFor(foundUser.displayName || foundUser.handle || foundUser.nominoId || '')
                            )}
                            {foundUser.online && (
                              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-canvas bg-[#10b981]" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-[13.5px] font-semibold text-ink">
                              {foundUser.displayName || (foundUser.handle ? `@${foundUser.handle}` : formatId(foundUser.nominoId ?? ''))}
                            </div>
                            <div className="text-[11.5px] text-mute">
                              {foundUser.isSelf
                                ? 'Your own account'
                                : alreadySavedByMe
                                  ? 'Already saved'
                                  : foundUser.online
                                    ? 'Active · Verified account'
                                    : 'Verified account'}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </form>
                )}

                {/* Saved Contacts List */}
                {contacts.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#d9e0ec] bg-canvas/60 px-4 py-6 text-center text-[13px] text-mute">
                    No saved contacts yet. Search by ID or @username above to add someone.
                  </div>
                ) : (
                  <ul className="divide-y divide-hair rounded-2xl border border-[#e4e7ee] bg-white">
                    {contacts.map((c) => {
                      const title = c.displayName || (c.handle ? `@${c.handle}` : labelTarget(c.nominoId))
                      const sub = c.handle ? `@${c.handle} · ${formatId(c.nominoId)}` : formatId(c.nominoId)
                      return (
                        <li key={c.nominoId} className="flex items-center justify-between gap-3 px-3.5 py-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-canvas text-[12px] font-semibold text-ink">
                              {c.avatarUrl ? (
                                <img src={c.avatarUrl} alt={title} className="h-full w-full rounded-full object-cover" />
                              ) : (
                                initialsFor(title)
                              )}
                              {c.online && (
                                <span
                                  title="Active"
                                  className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#10b981]"
                                />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate text-[14px] font-semibold text-ink">{title}</div>
                              <div className="truncate text-[12px] text-mute">{sub}</div>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onClose()
                                onCall(c.nominoId)
                              }}
                              className="inline-flex h-8 items-center gap-1 rounded-full bg-brandSoft px-3 text-[12px] font-semibold text-brand transition hover:bg-brand hover:text-white"
                            >
                              <Phone size={12.5} /> Call
                            </button>
                            {onRemoveContact && (
                              <button
                                type="button"
                                disabled={contactBusy}
                                aria-label={`Remove ${title}`}
                                onClick={() => void handleRemoveContact(c.nominoId)}
                                className="grid h-8 w-8 place-items-center rounded-full text-mute transition hover:bg-badSoft hover:text-bad disabled:opacity-45"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
