import { useState } from 'react'
import { toast } from 'sonner'
import { Check, LogOut, Mic } from 'lucide-react'
import { CALL } from '@shared/config/call'
import { dialTarget } from '@shared/nomino-id'
import { useDeviceTest } from '@/hooks/useDeviceTest'
import { NotificationsPanel } from './AccountPanels'
import { perform } from './LiveCalls'
import { Card, Check1, DeviceLine, Ring } from './pages/Account'
import type { Account, WorkspaceProps } from './workspace-types'
import { labelTarget, minuteRate } from './workspace-format'

const button = 'mt-3 h-11 rounded-full bg-ink px-6 text-[14px] font-semibold text-white disabled:opacity-45'
export function LiveAccount({ account, ...actions }: WorkspaceProps & { account: Account }) {
  const initial = account.ratePerSecond ?? String(CALL.DEFAULT_RATE_PER_SECOND)
  const [rate, setRate] = useState(initial)
  const [contact, setContact] = useState('')
  const [busy, setBusy] = useState(false)
  const device = useDeviceTest()
  const validRate = /^\d{1,12}$/.test(rate) && BigInt(rate) >= CALL.MIN_RATE_PER_SECOND && BigInt(rate) <= CALL.MAX_RATE_PER_SECOND
  const saved = account.rateConfirmed && rate === initial
  const steps = [!!account.handle, !!account.address, !!account.rateConfirmed, !!device.result?.mic]
  async function save(action: () => unknown, success: string) {
    setBusy(true)
    try { await action(); toast.success(success) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Please try again.') }
    finally { setBusy(false) }
  }
  return <div className="grid gap-5 xl:grid-cols-2">
    <Card title="Get paid" subtitle={`People call you as @${account.handle} or ${labelTarget(account.nominoId)}.`}>
      <form onSubmit={e => {e.preventDefault(); if (validRate) void save(() => actions.onSaveProfile?.({ handle: account.handle ?? '', displayName: account.displayName ?? '', ratePerSecond: rate }), 'Call rate saved.')}}>
        <label className="text-[15px] font-bold" htmlFor="incoming-rate">Incoming call rate</label>
        <input className="field mt-3" id="incoming-rate" value={rate} inputMode="numeric" onChange={e => setRate(e.target.value)} />
        <p className="mt-2 text-sm text-mute">Units per second. 1,000,000 units = 1 USDC. {validRate && minuteRate(rate)}</p>
        <button className={button} disabled={!validRate || saved || busy}>{saved ? 'Saved' : 'Confirm rate'}</button>
      </form>
    </Card>
    <Card title="Get ready" subtitle="Set up your account for test calls.">
      <Ring done={steps.filter(Boolean).length} total={steps.length} />
      <ul className="mt-3 divide-y divide-hair">{['Choose a username','Link your wallet','Confirm your incoming rate','Test your microphone'].map((label,i) => <Check1 key={label} done={steps[i]}>{label}</Check1>)}</ul>
    </Card>
    <Card title="Test your setup" subtitle="Check your microphone and network connection." icon={<Mic size={20} />}>
      <button className={button} onClick={device.run} disabled={device.running}>{device.running ? 'Testing…' : 'Run test'}</button>
      {device.result && <ul className="mt-4 space-y-2"><DeviceLine ok={device.result.mic} good="Microphone works." bad="Microphone access was blocked." /><DeviceLine ok={device.result.stun} good="Network route found." bad="No public route found." />{device.result.turnConfigured && <DeviceLine ok={device.result.relay} good="Relay reachable." bad="Relay unreachable." />}</ul>}
    </Card>
    <Card title="Contacts" subtitle="People you add can call you for free.">
      <form onSubmit={e => {e.preventDefault(); const target = dialTarget(contact); if (target) void save(async () => {await actions.onAddContact?.(target);setContact('')},'Contact saved.')}}>
        <input className="field" aria-label="Contact ID or handle" placeholder="Nomino ID or @handle" value={contact} onChange={e => setContact(e.target.value)} />
        <button className={button} disabled={busy || !dialTarget(contact)}>Add contact</button>
      </form>
      <ul className="mt-3 divide-y divide-hair">{actions.contacts?.map(c => <li key={c.nominoId} className="flex items-center gap-2 py-2"><Check size={15}/>{labelTarget(c.nominoId)}<button disabled={busy} className="ml-auto text-brand" onClick={() => void save(() => actions.onRemoveContact?.(c.nominoId), 'Contact removed.')}>Remove</button></li>)}</ul>
    </Card>
    {actions.onEnableNotifications && <NotificationsPanel actions={actions} run={perform} />}
    <Card title="Session" subtitle={`Signed in as @${account.handle ?? labelTarget(account.nominoId)}.`} icon={<LogOut size={19} />}>
      <button
        type="button"
        disabled={busy}
        onClick={() => void perform(actions.onSignOut)}
        className="inline-flex h-11 items-center gap-2 rounded-full border border-bad/25 bg-badSoft px-6 text-[14px] font-semibold text-bad transition-colors hover:bg-bad hover:text-white disabled:opacity-45"
      >
        <LogOut size={16} strokeWidth={1.8} /> Sign out
      </button>
    </Card>
  </div>
}
