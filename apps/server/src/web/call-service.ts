import { androidPush } from './android-push.ts'
import type { PoolClient } from 'pg'
import type { z } from 'zod'
import { CALL } from '../../../../packages/shared/src/config/call.ts'
import { dialTarget } from '../../../../packages/shared/src/nomino-id.ts'
import { config } from '../config.ts'
import { db, rateLimited } from '../db/index.ts'
import { log } from '../log.ts'
import { turnCredentialsFor } from '../signaling/turn.ts'
import { transition, type Event, type Phase, type Role } from './lifecycle.ts'
import type { signalMessage } from './messages.ts'
import { notifyInvite } from './push.ts'
import { publicRate, resolveTarget } from './routes.ts'

type Message = z.infer<typeof signalMessage>
type Health = Extract<Message, {t:'media:health'}>['status']
type Flow = { sent: number, received: number, peerSent: number, stalls: number, at: number, muted: boolean }
type Row = {
  lab_budget:string|null, lab_rate:string|null,
  caller_flow: Flow | null, callee_flow: Flow | null,
  temporary:boolean, id: string, caller: string, callee: string | null, target: string, rate: string, state: Phase,
  reason: string | null, caller_device: string, answer_device: string | null, default_rate: boolean,
  caller_ready: boolean, callee_ready: boolean, caller_seen: string, callee_seen: string,
  caller_health: Health, callee_health: Health, recovery_until: string | null, revision: number,
  deadline_ms: string, active_at: Date | null, created_at: Date, ended_at: Date | null,
  from_label: string, caller_avatar: string, callee_avatar: string, caller_name: string, callee_name: string
}
type Packet = {t: string, callId: string, [key:string]: unknown}
const select = `select c.*, coalesce('@'||u.handle,u.nomino_id) as from_label,
  u.display_name as caller_name, u.avatar_url as caller_avatar,
  r.display_name as callee_name, r.avatar_url as callee_avatar
  from web_calls c join users u on u.id=c.caller left join users r on r.id=c.callee`
const error = (callId:string,code:string):Packet => ({t:'error',callId,code})
const waiting = (c:Row) => c.state === 'calling' || c.state === 'ringing'
function health(c: Row, now: number) {
  if (c.state !== 'active') return c.state
  if (now - Math.min(Number(c.caller_seen), Number(c.callee_seen)) >= CALL.STALE_MEDIA_MS) return 'reconnecting'
  for (const status of ['interrupted','reconnecting','degraded'])
    if (c.caller_health === status || c.callee_health === status) return status
  return 'healthy'
}
function state(c:Row, uid:string):Packet {
  const out = c.caller === uid
  const reveal = !out || !(c.state === 'calling' || c.reason === 'no_answer' || c.reason === 'cancelled')
  const now = Date.now()
  return { t:'call:state',callId:c.id,phase:c.state,revision:c.revision,media:health(c,now),
    ...(c.lab_budget?{labBudget:Number(c.lab_budget),labRate:Number(c.lab_rate)}:{}),
    direction:out?'outgoing':'incoming',peer:out?c.target:c.from_label,
    peerDisplayName:reveal&&!(out&&c.temporary)?(out?c.callee_name:c.caller_name):undefined,
    peerAvatarUrl:reveal&&!(out&&c.temporary)?(out?c.callee_avatar:c.caller_avatar):undefined,
    ratePerSecond:reveal?String(c.rate):undefined,rateIsDefault:reveal?c.default_rate:undefined,
    elapsedMs:c.active_at?Math.max(0,(c.ended_at?+new Date(c.ended_at):now)- +new Date(c.active_at)):0,
    ageMs:Math.max(0,now- +new Date(c.created_at)), expiresAt:Number(c.deadline_ms), reason:c.reason??undefined }
}
async function transaction<T>(work:(tx:PoolClient)=>Promise<T>) {
  const tx=await db().connect()
  try {
    await tx.query('begin')
    const result=await work(tx)
    await tx.query('commit')
    return result
  } catch(e) {
    await tx.query('rollback')
    throw e
  } finally { tx.release() }
}
async function publish(tx:PoolClient,recipient:string,device:string|null,payload:Packet) {
  await tx.query('insert into web_signals(recipient,device,payload) values($1,$2,$3::jsonb)',
    [recipient,device,JSON.stringify(payload)])
}
// State events are pointers. Reading the current row at delivery suppresses stale rings,
// crossed answers, and reconnects after a cancellation. Never persist TURN credentials.
async function announce(tx:PoolClient,c:Row) {
  const pointer={t:'call:state',callId:c.id,revision:c.revision}
  await publish(tx,c.caller,c.caller_device,pointer)
  if (c.callee && c.reason!=='busy') await publish(tx,c.callee,c.lab_budget?c.answer_device:null,pointer)
}
async function advance(tx:PoolClient,c:Row,role:Role,event:Event,answerDevice?:string) {
  const next=transition(c.state,role,event)
  if(!next) return false
  const now=Date.now()
  const deadline=next.state==='connecting'?now+config.connectTimeoutMs:
    next.state==='active'?now+Math.min(CALL.MAX_FREE_MS,
      c.lab_budget?Math.floor(Number(c.lab_budget)/Number(c.lab_rate))*1000:CALL.MAX_FREE_MS):Number(c.deadline_ms)
  const {rows}=await tx.query(`update web_calls set state=$2,reason=$3,deadline_ms=$4,
    answer_device=coalesce(answer_device,$5),revision=revision+1,
    caller_seen=case when $2='active' then $6 else caller_seen end,
    callee_seen=case when $2='active' then $6 else callee_seen end,
    active_at=case when $2='active' then now() else active_at end,
    ended_at=case when $2='ended' then now() else ended_at end where id=$1 returning *`,
    [c.id,next.state,next.reason??null,deadline,answerDevice??null,now])
  Object.assign(c,rows[0])
  await announce(tx,c)
  return true
}
function expired(c:Row,now:number) {
  if(now>=Number(c.deadline_ms)) return true
  return c.state==='active' && (now>=Math.min(Number(c.caller_seen),Number(c.callee_seen))+CALL.RECOVERY_MS ||
    (c.recovery_until!=null && now>=Number(c.recovery_until)))
}
async function expire(tx:PoolClient,c:Row) {
  if(c.lab_budget && c.state==='active' && Date.now()>=Number(c.deadline_ms))
    return advance(tx,c,'server','lab_limit')
  return advance(tx,c,'server',waiting(c)?'timeout':c.state==='active'?'network':'lock_timeout')
}
export async function sweepCalls(users?:string[]) {
  await transaction(async tx=>{
    const now=Date.now()
    const {rows}=await tx.query<Row>(`select * from web_calls where state<>'ended'
      and ($1::uuid[] is null or caller=any($1) or callee=any($1))
      and (deadline_ms is null or deadline_ms<=$2 or recovery_until<=$2 or
        (state='active' and least(caller_seen,callee_seen)<=$3)) order by id for update`,
      [users??null,now,now-CALL.RECOVERY_MS])
    for(const c of rows) await expire(tx,c)
  })
}

// Keep the persistent WebSocket dispatcher independent from slow notification providers.
// Serverless requests must await delivery attempts before returning.
async function notify(owner:string,id:string,deadline:number,background:boolean) {
  const delivery=Promise.allSettled([
    notifyInvite(owner,id,deadline,deadline===0),androidPush(owner,id,deadline,deadline===0),
  ])
  if(!background) await delivery
}

async function invite(uid:string,device:string,m:Extract<Message,{t:'call:invite'}>,background:boolean):Promise<Packet[]> {
  const id=m.callId, limits=config.rateLimits
  const target=dialTarget(m.to.trim())??(/^[a-z][a-z0-9_]{2,19}$/i.test(m.to.trim())?dialTarget('@'+m.to.trim()):null)
  if(!target) return [error(id,'invalid-target')]
  const previous=async (connection:Pick<PoolClient,'query'>) => {
    const old=(await connection.query<Row>(select+' where c.id=$1',[id])).rows[0]
    if(!old) return
    return old.caller===uid && old.caller_device===device && old.target===target
      ?state(old,uid):error(id,'invalid-call')
  }
  await sweepCalls([uid])
  const existing=await previous(db())
  if(existing) return [existing]
  if(await rateLimited('dial',uid,limits.callsPerUser,limits.windowSeconds)) return [error(id,'rate-limited')]
  const peer=await resolveTarget(target,uid)
  if(peer?.id===uid) return [error(id,'self-call')]
  const users=peer?[uid,peer.id]:[uid]
  if(peer) await sweepCalls([peer.id])
  const limited=peer && (await rateLimited('web-ring-pair',uid+'/'+peer.id,limits.ringsPerPair,limits.windowSeconds))
  const result=await transaction(async tx=>{
    // Lock in canonical order before checking either side's busy state.
    const {rows}=await tx.query('select id,rate_confirmed,rate_per_second,incoming_policy from users where id=any($1::uuid[]) order by id for update',[users])
    const duplicate=await previous(tx)
    if(duplicate) return {packet:duplicate}
    const recipient=rows.find(r=>r.id===peer?.id)
    if(!rows.find(r=>r.id===uid)?.rate_confirmed) return {packet:error(id,'confirm-rate')}
    const {rows:relations}=await tx.query('select kind from web_relations where owner=$1 and peer=$2',[peer?.id??null,uid])
    const pass=peer?.temporary && (await tx.query(`select 1 from web_passes where alias=$1 and owner=$2
      and guest=$3 and expires_at>now() and not revoked for update`,[target,peer.id,uid])).rowCount===1
    const free=!!pass || relations.some(r=>r.kind==='contact')
    const suppressed=limited || (peer?.temporary && !pass) || !recipient?.rate_confirmed || relations.some(r=>r.kind==='block') ||
      recipient.incoming_policy==='nobody'||(!free && recipient.incoming_policy==='contacts')
    let callee:string|null=suppressed?null:recipient.id
    if(callee){
      const recent=await tx.query(`select count(*) as ignored from web_calls where callee=$2
        and caller=$1 and reason in ('declined','no_answer','cancelled')
        and created_at>now()-$3*interval '1 millisecond'`,
        [uid,callee,CALL.COOLDOWN_MS])
      if(Number(recent.rows[0].ignored)>=CALL.UNANSWERED_LIMIT) callee=null
      const volume=await tx.query("select count(*) as n from web_calls where callee=$1 and created_at>now()-$2*interval '1 second'",[callee,limits.windowSeconds])
      if(Number(volume.rows[0].n)>=limits.ringsPerCallee) callee=null
    }
    const live=await tx.query("select caller,callee from web_calls where state<>'ended' and (caller=any($1::uuid[]) or callee=any($1::uuid[]))",[users])
    if(live.rows.some(r=>r.caller===uid||r.callee===uid)) return {packet:error(id,'already-in-call')}
    // A simulation is explicitly free. Never turn a production paid invitation into a Lab call.
    const simulation=!free && m.lab
    let labDevice:string|null=null
    if(simulation){
      const settings=await tx.query('select * from web_lab_settings where owner=any($1::uuid[]) order by owner for update',[users])
      const self=settings.rows.find(r=>r.owner===uid && r.device===device)
      if(Number(self?.budget)!==simulation.budget || simulation.budget<simulation.rate)
        return {packet:error(id,'check-lab-budget')}
      const receiver=settings.rows.find(r=>r.owner===callee && r.receive)
      if(!receiver || Number(publicRate(recipient))!==simulation.rate) return {packet:error(id,'lab-unavailable')}
      labDevice=receiver.device
    }
    const deadline=Date.now()+CALL.RING_TIMEOUT_MS
    const inserted=await tx.query(`insert into web_calls(id,caller,callee,target,rate,state,caller_device,default_rate,deadline_ms,temporary,lab_budget,lab_rate,answer_device)
      values($1,$2,$3,$4,$5,'calling',$6,$7,$8,$9,$10,$11,$12) on conflict do nothing returning *`,
      [id,uid,callee,target,free||simulation?'0':publicRate(recipient??{rate_per_second:null}),device,!free&&recipient?.rate_per_second==null,deadline,!!pass,
        simulation?simulation.budget:null,simulation?simulation.rate:null,labDevice])
    if(!inserted.rowCount) return {packet:error(id,'invalid-call')}
    const c=inserted.rows[0] as Row
    if(callee && live.rows.length) {
      await advance(tx,c,'server','busy')
      return {packet:state(c,uid)}
    }
    if(callee) await publish(tx,callee,labDevice,{t:'call:state',callId:id,revision:0})
    return {packet:state(c,uid),callee:simulation?null:callee,deadline}
  })
  if(result.callee) await notify(result.callee,id,result.deadline,background)
  return [result.packet]
}

export async function dispatch(uid:string,device:string,m:Message,background=false):Promise<Packet[]> {
  if(m.t==='call:invite') return invite(uid,device,m,background)
  const id=m.callId
  if(m.t==='rtc:config' && await rateLimited('turn',uid,10,60)) return [error(id,'rate-limited')]
  if(m.t==='rtc:stats' && await rateLimited('media-stats',uid,16,60)) return []
  let cancelRing: string | null = null
  const result: Packet[] = await transaction(async tx=>{
    const c=(await tx.query<Row>(select+' where c.id=$1 for update of c',[id])).rows[0]
    if(!c) return [error(id,'call-ended')]
    const caller=c.caller===uid && c.caller_device===device
    if(!caller && !(c.callee===uid && (!c.answer_device||c.answer_device===device))) return [error(id,'invalid-call')]
    const role=caller?'caller':'callee'
    if(c.state!=='ended'&&expired(c,Date.now())) await expire(tx,c)
    if(c.state==='ended') return [state(c,uid)]
    if(m.t.startsWith('rtc:')||m.t.startsWith('media:')){
      if(!(c.state==='connecting'||c.state==='active')||!c.callee||!c.answer_device||String(c.rate)!=='0')
        return [error(id,'invalid-state')]
      if(m.t==='rtc:config') return [{t:m.t,callId:id,...turnCredentialsFor(uid)}]
      if(m.t==='media:ready'){
        if(c.state==='connecting'){
          const col=caller?'caller_ready':'callee_ready'
          await tx.query(`update web_calls set ${col}=true where id=$1`,[id])
          if(caller?c.callee_ready:c.caller_ready) await advance(tx,c,'server','verified')
        }
        return [state(c,uid)]
      }
      if(m.t==='media:health'){
        if(c.state!=='active') return [state(c,uid)]
        const now=Date.now()
        const seen=caller?'caller_seen':'callee_seen', status=caller?'caller_health':'callee_health'
        const flow=caller?'caller_flow':'callee_flow'
        const peer=caller?c.callee_flow:c.caller_flow
        const prev=c[flow]
        let sample=prev
        if(m.sentPackets!=null && m.receivedPackets!=null) {
          // Compare deltas, never speech amplitude. Require two samples from both ends.
          const stalled=peer && prev && now-peer.at<CALL.STALE_MEDIA_MS &&
            now-prev.at<CALL.STALE_MEDIA_MS && !peer.muted && peer.sent>prev.peerSent &&
            m.receivedPackets===prev.received && m.status!=='interrupted'
          sample={sent:m.sentPackets, received:m.receivedPackets, at:now,
            muted:m.muted!==false || m.status==='interrupted',
            peerSent:peer?.sent??0, stalls:stalled?prev.stalls+1:0}
        }
        const oneWay=(sample?.stalls??0)>=2 && m.status!=='interrupted'
        c[seen]=String(now)
        c[status]=oneWay?'reconnecting':m.status
        const broken=[c.caller_health,c.callee_health].some(v=>v==='interrupted'||v==='reconnecting')
        await tx.query(`update web_calls set ${seen}=$2,${status}=$3,recovery_until=$4,${flow}=$5 where id=$1`,
          [id,now,c[status],broken?(c.recovery_until??now+CALL.RECOVERY_MS):null,sample])
        return [{t:'media:health',callId:id,status:health(c,now),restart:oneWay}]
      }
      if(m.t==='rtc:stats'){
        if(c.state==='active') log.info('call media sample',{...m,participant:role})
        return []
      }
      if((m.t==='rtc:offer'&&!caller)||((m.t==='rtc:answer'||m.t==='rtc:restart')&&caller)) return [error(id,'invalid-state')]
      await publish(tx,caller?c.callee:c.caller,caller?c.answer_device:c.caller_device,{...m})
      return []
    }
    const wasWaiting=waiting(c)
    if(m.t==='call:answer' && !caller && waiting(c)) {
      const permitted=await tx.query(`select 1 from users u where u.id=$1 and u.incoming_policy<>'nobody'
        and not exists(select 1 from web_relations where owner=$1 and peer=$2 and kind='block')
        and (case when $3 then exists(select 1 from web_passes where alias=$4 and owner=$1
          and guest=$2 and expires_at>now() and not revoked for update)
        else (not $6 and exists(select 1 from web_relations where owner=$1 and peer=$2 and kind='contact'))
          or ($6 and u.incoming_policy='everyone' and exists(select 1 from web_lab_settings
            where owner=$1 and device=$7 and receive)
            and coalesce(u.rate_per_second,$8::bigint)=$9::bigint
            and exists(select 1 from web_lab_settings where owner=$2 and device=$10 and budget=$11))
          or ($5 and u.incoming_policy='everyone') end)`,
        [uid,c.caller,c.temporary,c.target,String(c.rate)!=='0',!!c.lab_budget,device,
          String(CALL.DEFAULT_RATE_PER_SECOND),c.lab_rate,c.caller_device,c.lab_budget])
      if(!permitted.rowCount){
        await advance(tx,c,'server','timeout')
        if(!c.lab_budget) cancelRing=uid
        return [state(c,uid)]
      }
    }
    const event=(m.t==='call:end'?m.reason:m.t.slice(5)) as Event
    if(m.t==='call:delivered'&&!caller&&c.state==='ringing') return []
    if(m.t==='call:answer'&&!caller&&c.state==='connecting') return [state(c,uid)]
    if(c.state==='connecting' && event==='network') await advance(tx,c,'server','lock_timeout')
    else if(!await advance(tx,c,role,event,event==='answer'?device:undefined)) return [error(id,'invalid-state')]
    if(wasWaiting && !waiting(c) && !c.lab_budget) cancelRing=c.callee
    // Neither rail has passed a funded two-device validation. Never release paid media.
    if(c.state==='connecting' && String(c.rate)!=='0') await advance(tx,c,'server','lock_timeout')
    return [state(c,uid)]
  })
  if(cancelRing) await notify(cancelRing,id,0,background)
  return result
}

export async function inbox(uid:string,device:string,after:number) {
  const {rows}=await db().query<{id:string,payload:Packet}>(`select id,payload from web_signals where recipient=$1
    and id>$2 and (device is null or device=$3) and created_at>now()-interval '2 minutes' order by id limit 64`,[uid,after,device])
  const packets:Packet[]=[]
  if(!rows.length) return {lastId:after,packets}
  const ids=Array.from(new Set(rows.map(row=>row.payload.callId).filter(Boolean)))
  const calls=await db().query<Row>(select+' where c.id=any($1::uuid[]) and (c.caller=$2 or c.callee=$2)',[ids,uid])
  const byId=new Map(calls.rows.map(c=>[c.id,c]))
  const sent=new Set<string>()
  for(const {payload:m} of rows){
    if(!m.callId) continue
    const c=byId.get(m.callId)
    if(!c || (uid===c.caller&&c.caller_device!==device)) continue
    if(c.state!=='ended'&&expired(c,Date.now())) continue
    if(m.t==='call:state'){
      if(sent.has(c.id)) continue
      sent.add(c.id)
      if(uid===c.callee&&c.answer_device&&c.answer_device!==device) packets.push({t:'call:answered_elsewhere',callId:c.id})
      else packets.push(state(c,uid))
    } else if((c.state==='active'||c.state==='connecting') && (uid===c.caller||device===c.answer_device)) packets.push(m)
  }
  return {lastId:Number(rows[rows.length-1]?.id??after),packets}
}

export async function currentCalls(uid:string,device:string) {
  const {rows}=await db().query<Row>(select+` where c.state<>'ended' and
    ((c.caller=$1 and c.caller_device=$2) or (c.callee=$1 and (c.answer_device is null or c.answer_device=$2)))`,
    [uid,device])
  return rows.filter(c=>!expired(c,Date.now())).map(c=>state(c,uid))
}
