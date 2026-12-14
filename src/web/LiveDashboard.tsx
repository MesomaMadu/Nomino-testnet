import { useEffect, useMemo, useState } from 'react'

import { arcTestnet } from 'viem/chains'
import { Frame } from './Frame'
import { Overview } from './pages/Overview'
import { WalletPage } from './pages/Wallet'
import { CallsPage } from './pages/Calls'
import { LiveAccount } from './LiveAccount'
import { AccountContactsModal } from './AccountContactsModal'
import { LiveCallDialog, LiveCallDock, perform } from './LiveCalls'
import { buildAllSeries } from './series'
import { navigate } from './navigation'
import { amount, duration, labelTarget, reasonLabel, safeTxUrl } from './workspace-format'
import { formatCallTimestamp, isSameLocalDay, useSyncedClock } from './time-sync'
import { formatId } from '@shared/nomino-id'
import { shortAddr } from '@/lib/format'
import type { Account, Recent, WorkspaceProps } from './workspace-types'
import type { CallFilter, WebCallRow, WebPage } from './types'

const faucet = 'https://faucet.circle.com'
function rowFor(call: Recent, now: Date): WebCallRow {
  const tx = safeTxUrl(call.txUrl)
  return { id:call.id, name:call.peerDisplayName || labelTarget(call.peer), handle:call.peer, avatarUrl:call.peerAvatarUrl ?? null,
    when:formatCallTimestamp(call.at, now),duration:duration(call.seconds),amount:amount(call.amount ?? '0'),
    tone:Number(call.amount) > 0 ? (call.direction === 'incoming' ? 'earn' : 'pay') : 'none',
    kind:call.reason === 'completed' || call.seconds ? call.direction : 'missed',
    state:call.settled ? 'settled' : reasonLabel(call.reason),canReclaim:false,links:tx ? [{label:'Settlement',url:tx}] : [],
  }
}
export function LiveDashboard(props: WorkspaceProps & { account: Account; page: WebPage; wrongChain: boolean; onSwitch: () => Promise<void>; onExport: () => Promise<void> }) {
  const {account, page, recents = [], contacts = []} = props
  const [switching,setSwitching] = useState(false)
  const [query,setQuery] = useState('')
  const [filter,setFilter] = useState<CallFilter>('all')
  const [target,setTarget] = useState<string | null>(() => sessionStorage.getItem('nomino:pending-target'))
  const [copied,setCopied] = useState(false)
  const [accountModalOpen,setAccountModalOpen] = useState(false)
  const [photoModalOpen,setPhotoModalOpen] = useState(false)
  const clock = useSyncedClock(30_000)
  const nowMs = clock.getTime()
  const rows = useMemo(() => recents.map((r) => rowFor(r, clock)),[recents, clock])
  const series = useMemo(() => buildAllSeries(recents, nowMs),[recents, nowMs])
  const balance = props.balance != null ? Number(props.balance)/1e6 : null
  const todayCalls = recents.filter((r) => isSameLocalDay(r.at, clock) && (r.reason === 'completed' || r.seconds))
  const sum = (data:Recent[], direction:Recent['direction']) => data.reduce((n,r)=> r.direction === direction ? n+Number(r.amount ?? 0)/1e6 : n,0)
  const setup = account.rateConfirmed ? null : {done:2,total:3}
  useEffect(()=>{sessionStorage.removeItem('nomino:pending-target')},[])
  useEffect(()=>{if(copied){const timer=setTimeout(()=>setCopied(false),1800);return ()=>clearTimeout(timer)}},[copied])
  async function copy() {await navigator.clipboard.writeText(account.address!);setCopied(true)}
  function openCall(value='') {setTarget(value)}
  const table = {rows,onCall:openCall,reclaimBusy:false,onReclaim:()=>{}}
  const network = arcTestnet.name
  return <>
    <Frame page={page} onPage={navigate} handle={account.handle ?? ''} displayName={account.displayName} avatarUrl={account.avatarUrl} alerts={setup ? [{id:'profile',tone:'info',title:'Confirm your call rate',body:'Open Settings to enable test calls.',page:'account'}] : []}
      onNewCall={()=>openCall()} newCallDisabled={!!props.call && props.call.phase !== 'ended'} onSearch={q=>{setQuery(q);setFilter('all');navigate('calls')}} onSignOut={()=>void perform(props.onSignOut)}
      onOpenAccountContacts={()=>setAccountModalOpen(true)} photoModalOpen={photoModalOpen} onPhotoModalChange={setPhotoModalOpen}>
      {props.notice && <p role="status" className="mb-3 rounded-2xl bg-canvas p-3 text-sm">{props.notice}</p>}
      {page==='overview' && <Overview {...table} balance={balance} network={network} series={series} escrow={0} spentToday={sum(todayCalls,'outgoing')} earnedToday={sum(todayCalls,'incoming')}
        callsToday={{spent:todayCalls.filter(c=>c.direction==='outgoing').length,earned:todayCalls.filter(c=>c.direction==='incoming').length}}
        contacts={contacts.map(c=>({name:c.displayName || labelTarget(c.nominoId),sub:c.handle ? '@'+c.handle : 'Contact',handle:c.nominoId,avatarUrl:c.avatarUrl ?? null,online:Boolean(c.online)}))}
        handle={account.handle ?? ''} displayName={account.displayName} nominoId={formatId(account.nominoId)} now={clock}
        rateLabel={account.ratePerSecond ? `Rate · $${(Number(account.ratePerSecond) * 60 / 1e6).toFixed(5)}/min` : 'Default rate · $0.00006/min'}
        setup={setup} onPage={navigate} onOpenContacts={()=>setAccountModalOpen(true)} faucetUrl={faucet}/>}
      {page==='calls' && <CallsPage {...table} totals={{spent:sum(recents,'outgoing'),earned:sum(recents,'incoming'),calls:recents.length,talkMinutes:recents.reduce((n,c)=>n+(c.seconds ?? 0),0)/60}} query={query} onQuery={setQuery} filter={filter} onFilter={setFilter}/>}
      {page==='wallet' && <WalletPage addressShort={shortAddr(account.address)} copied={copied} onCopy={()=>void perform(copy)} balance={balance} network={network}
        escrow={0} inCall={props.call?.phase==='active'} activity={rows.filter(r=>r.tone!=='none').map(r=>({id:r.id,title:r.name,when:r.when,amount:r.amount,tone:r.tone==='earn'?'earn':'pay'}))}
        onAddFunds={()=>void perform(props.onAddFunds)} onReceive={()=>void perform(copy,'Wallet address copied.')} onExport={()=>void perform(props.onExport)}
        wrongChain={props.wrongChain} switching={switching} onSwitch={()=>void perform(async()=>{setSwitching(true);try{await props.onSwitch()}finally{setSwitching(false)}})}/>}
      {page==='account' && <LiveAccount {...props} />}
    </Frame>
    <AccountContactsModal
      open={accountModalOpen}
      account={account}
      contacts={contacts}
      onClose={() => setAccountModalOpen(false)}
      onOpenPhoto={() => setPhotoModalOpen(true)}
      onSaveProfile={props.onSaveProfile}
      onAddContact={props.onAddContact}
      onRemoveContact={props.onRemoveContact}
      onCall={openCall}
    />
    {target!==null && (!props.call || props.call.phase==='ended') && <LiveCallDialog initial={target} onClose={()=>setTarget(null)} actions={props}/>}
    {props.call && <LiveCallDock call={props.call} actions={props}/>}
  </>
}
