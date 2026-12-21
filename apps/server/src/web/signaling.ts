import { purgeNotes } from './voice-notes.ts'
import type { ServerWebSocket } from 'bun'
import { CALL } from '../../../../packages/shared/src/config/call.ts'
import { config } from '../config.ts'
import { log } from '../log.ts'
import { db } from '../db/index.ts'
import { currentCalls, dispatch, inbox, sweepCalls } from './call-service.ts'
import { signalMessage } from './messages.ts'

export interface Peer {
  uid: string
  sid: string
  device: string
  lastSeen: number
  count: number
  window: number
}
type Socket = ServerWebSocket<Peer>
const sockets = new Set<Socket>()
const cursor = new WeakMap<Socket, number>()
// One writer orders all invite, device, and timer events. A DB failure never poisons the queue.
let work = Promise.resolve()
let pendingMessages = 0
const pendingPerSocket = new WeakMap<Socket, number>()
export function queueMessage(ws: Socket, raw: string) {
  const queued = pendingPerSocket.get(ws) ?? 0
  if (pendingMessages >= config.maxPendingSignalMessages || queued >= config.maxPendingPerSocket) {
    ws.close(1013)
    return
  }
  pendingMessages++
  pendingPerSocket.set(ws, queued + 1)
  void enqueue(async () => {
    try {
      await receive(ws, raw)
    } finally {
      pendingMessages--
      pendingPerSocket.set(ws, (pendingPerSocket.get(ws) ?? 1) - 1)
    }
  })
}
export function enqueue(fn: () => Promise<void>) {
  work = work.then(fn).catch(() => log.error('web signaling operation failed', {}))
  return work
}
function devices(uid: string | null) {
  return [...sockets].filter((s) => s.data.uid === uid && Date.now() - s.data.lastSeen < CALL.PRESENCE_TTL_MS)
}
function emit(ws: Socket, msg: object) {
  if (ws.getBufferedAmount() > config.maxBufferedBytes) ws.close(1009)
  else ws.send(JSON.stringify(msg))
}
export function connected(ws: Socket) {
  for (const other of sockets)
    if (other.data.uid === ws.data.uid && other.data.device === ws.data.device) {
      sockets.delete(other)
      other.close(4001)
    }
  if ([...sockets].filter(other => other.data.uid === ws.data.uid).length >= config.maxSocketsPerUser) {
    ws.close(1008)
    return
  }
  sockets.add(ws)
  // Begin at the live cursor. Reconcile outstanding invitations separately.
  void enqueue(async () => {
    if(!sockets.has(ws)) return
    const {rows}=await db().query('select max(id) as last from web_signals where recipient=$1',[ws.data.uid])
    cursor.set(ws, Number(rows[0]?.last??0))
    const current=await currentCalls(ws.data.uid,ws.data.device)
    if(!sockets.has(ws)) return
    for(const packet of current) emit(ws,packet)
    await drain(ws)
  })
}
export function disconnected(ws:Socket){ sockets.delete(ws) }
async function drain(ws:Socket){
  if(!sockets.has(ws)) return
  const res=await inbox(ws.data.uid,ws.data.device,cursor.get(ws)??0)
  if(!sockets.has(ws)) return
  cursor.set(ws,res.lastId)
  for(const m of res.packets) emit(ws,m)
}
export async function receive(ws:Socket,raw:string){
  if(!sockets.has(ws)) return
  let value:unknown
  try { value=JSON.parse(raw) } catch { return emit(ws,{t:'error',code:'bad-request'}) }
  const m=signalMessage.safeParse(value)
  if(!m.success) return emit(ws,{t:'error',code:'bad-request'})
  const packets=await dispatch(ws.data.uid,ws.data.device,m.data,true)
  for(const packet of packets) emit(ws,packet)
  if(!['media:health','rtc:stats','rtc:config'].includes(m.data.t)) await flush()
}
async function flush(){
  if(!sockets.size) return
  const users=Array.from(new Set([...sockets].map(ws=>ws.data.uid)))
  const {rows}=await db().query(`select recipient,max(id) as last from web_signals
    where recipient=any($1::uuid[]) group by recipient`,[users])
  const latest=new Map(rows.map(r=>[r.recipient, Number(r.last)]))
  for(const ws of sockets){
    const high=latest.get(ws.data.uid)??0
    if(high>(cursor.get(ws)??0)) await drain(ws)
  }
}
let lastCleanup=0
export async function restore(){ await sweepCalls() }
export async function sweep(){
  if(Date.now()-lastCleanup>=30000) {
    await db().query("delete from web_signals where created_at < now()-interval '2 minutes'")
    await purgeNotes()
    lastCleanup=Date.now()
  }
  await sweepCalls()
  await flush()
}
export function closeUser(uid: string) {
  for (const ws of devices(uid)) ws.close(4401)
}
export function pingPeers() {
  for (const ws of sockets) {
    if (Date.now() - ws.data.lastSeen >= CALL.PRESENCE_TTL_MS) ws.close(4401)
    else ws.ping()
  }
}
