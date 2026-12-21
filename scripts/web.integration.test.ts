import { afterAll, beforeAll, expect, mock, test } from 'bun:test'
import { readFile } from 'node:fs/promises'
import { createHmac } from 'node:crypto'
import Fastify from 'fastify'

import { PGlite } from '@electric-sql/pglite'
import type { ServerWebSocket } from 'bun'
import { CALL } from '../packages/shared/src/config/call.ts'
import { generateId } from '../packages/shared/src/nomino-id.ts'
import type { Peer } from '../apps/server/src/web/signaling.ts'
import * as originalDb from '../apps/server/src/db/index.ts'
import * as originalAuth from '../apps/server/src/auth/index.ts'
import * as originalPush from '../apps/server/src/web/push.ts'

// Exercise the real PostgreSQL schema, API handlers and signaling code without
// authenticating with an external identity provider or submitting a payment.
const pg = new PGlite()
const query = async (sql: string, params: unknown[] = []) => {
  const result = await pg.query(sql, params)
  return { rows: result.rows, rowCount: result.affectedRows || result.rows.length }
}
const pool = { query, connect: async () => ({ query, release() {} }) }
const caller = crypto.randomUUID(),
  callee = crypto.randomUUID()
const sessions: Record<string, string> = { caller, callee }
const tickets = new Map<string, string>()
mock.module('../apps/server/src/web/push.ts', () => ({
  ...originalPush, pushKey: 'fixture-enabled', notifyInvite: async () => {},
}))
mock.module('../apps/server/src/db/index.ts', () => ({
  ...originalDb,
  db: () => pool,
  rateLimited: async () => false,
  kv: () => ({ exists: async () => 0, set: async () => 'OK' }),
}))
mock.module('../apps/server/src/auth/index.ts', () => ({
  ...originalAuth,
  getSession: async (sid: string) =>
    sessions[sid] ? { userId: sessions[sid], createdAt: Date.now(), address: null } : null,
  issueWsTicket: async (bound: string) => {
    const key = crypto.randomUUID()
    tickets.set(key, bound)
    return key
  },
  consumeWsTicket: async (key: string) => {
    const value = tickets.get(key)
    tickets.delete(key)
    return value
  },
}))
const { ensureIdentity } = await import('../apps/server/src/web/identity.ts')
const { config } = await import('../apps/server/src/config.ts')
const { registerWeb } = await import('../apps/server/src/web/routes.ts')
const { buildApp } = await import('../apps/server/src/http/routes.ts')
const { connected, disconnected, receive, sweep } = await import('../apps/server/src/web/signaling.ts')
const app = await buildApp()
await registerWeb(app)
const api = (user: string, path: string, method: 'GET' | 'PUT' | 'POST' = 'GET', payload?: object) =>
  app.inject({
    method,
    url: path,
    payload,
    headers: { origin: 'http://localhost:5173', cookie: '__Host-sid=' + user },
  })
type Packet = { t: string; phase?: string; reason?: string; ratePerSecond?: string; code?: string }
function device(uid: string) {
  const packets: Packet[] = []
  const ws = {
    data: { uid, device: crypto.randomUUID(), lastSeen: Date.now() },
    send: (raw: string) => packets.push(JSON.parse(raw)),
    getBufferedAmount: () => 0,
    close() {},
  } as unknown as ServerWebSocket<Peer>
  connected(ws)
  return {
    ws,
    packets,
    send: (t: string, callId: string, extra: object = {}) =>
      receive(ws, JSON.stringify({ t, callId, ...extra })),
    last: () => packets[packets.length - 1],
  }
}
beforeAll(async () => {
  await pg.exec(await readFile(new URL('../apps/server/src/ledger/schema.sql', import.meta.url), 'utf8'))
  for (const [uid, handle] of [
    [caller, 'caller_a'],
    [callee, 'callee_b'],
  ]) {
    await query('insert into users(id,handle,rate_confirmed) values($1,$2,true)', [uid, handle])
    await ensureIdentity(uid)
  }
})
afterAll(async () => {
  await app.close()
  await pg.close()
})

test('profile routes require a session, preserve public ID, and expose only public creator fields', async () => {
  expect((await api('guest', '/web/account')).statusCode).toBe(401)
  const old = (await api('caller', '/web/account')).json()
  expect(old.nominoId.length).toBe(12)
  expect(old.id).toBeUndefined()
  expect(
    (
      await api('caller', '/web/account', 'PUT', {
        handle: 'a_new_name',
        displayName: 'A',
        ratePerSecond: '1667',
      })
    ).statusCode,
  ).toBe(200)
  expect((await api('caller', '/web/account')).json().nominoId).toBe(old.nominoId)
  const profile = (await api('guest', '/web/creator/a_new_name')).json()
  expect(profile).toEqual({ handle: 'a_new_name', displayName: 'A', ratePerSecond: '1667', isDefault: false })
  expect((await api('guest', '/web/creator/' + old.nominoId)).statusCode).toBe(404)
})

test('the microphone check only serves STUN when authenticated TURN is configured', async () => {
  const previous = { turnUrls: config.turnUrls, turnSecret: config.turnSecret }
  try {
    Object.assign(config, { turnUrls: ['turn:relay.example.test:3478'], turnSecret: 'test-fixture-only' })
    const probe = await api('caller', '/turn-credentials')
    expect(probe.statusCode).toBe(200)
    expect(probe.json<Record<string, unknown>>()).toEqual({
      iceServers: config.stunUrls.filter(url => /^stuns?:/i.test(url)).map(url => ({ urls: [url] })),
      turn: false, ttlSeconds: 0,
    })
    const { turnCredentialsFor } = await import('../apps/server/src/signaling/turn.ts')
    const relay = turnCredentialsFor(caller, 1000).iceServers.find(server => server.username)!
    const username = (1 + config.turnTtlSeconds) + ':' + caller
    expect(relay.username).toBe(username)
    expect(relay.credential).toBe(createHmac('sha1', 'test-fixture-only').update(username).digest('base64'))
  } finally {
    Object.assign(config, previous)
  }
})

test('push registration keeps the newest devices, refreshes duplicates and removes the signed-out device', async () => {
  const endpoint = (n: number) => 'https://fcm.googleapis.com/fixture-' + n
  const keys = { auth: 'A'.repeat(22), p256dh: 'B'.repeat(87) }
  for (let n = 0; n <= config.maxPushSubscriptions; n++)
    expect((await api('caller', '/web/push', 'PUT', { endpoint: endpoint(n), keys })).statusCode).toBe(200)
  const latest = endpoint(config.maxPushSubscriptions)
  expect((await api('caller', '/web/push', 'PUT', { endpoint: latest, keys })).statusCode).toBe(200)
  const saved = (await query('select endpoint from web_push where owner=$1', [caller])).rows
  expect(saved.length).toBe(config.maxPushSubscriptions)
  expect(saved).toContainEqual({ endpoint: latest })
  expect((await api('caller', '/web/push/unsubscribe', 'POST', { endpoint: latest })).statusCode).toBe(200)
  expect((await query('select endpoint from web_push where endpoint=$1', [latest])).rows.length).toBe(0)
})
test('race, role checks, free-contact media handshake, report and invisible block', async () => {
  const a = device(caller),
    b = device(callee),
    b2 = device(callee)
  const callId = crypto.randomUUID(),
    target = (await api('callee', '/web/account')).json().nominoId
  const callerId = (await api('caller', '/web/account')).json().nominoId
  await api('callee', '/web/contacts', 'PUT', { target: callerId })
  await a.send('call:invite', callId, { to: target })
  expect(a.last().phase).toBe('calling')
  expect(b.last().phase).toBe('calling')
  await a.send('call:delivered', callId)
  expect(a.last().code).toBe('invalid-state')
  await b.send('call:delivered', callId)
  expect(a.last().phase).toBe('ringing')
  await b.send('call:end', callId, { reason: 'missed_vouchers' })
  expect(b.last().code).toBe('invalid-state')
  await b.send('call:answer', callId)
  expect(a.last().phase).toBe('connecting')
  expect(b2.last().t).toBe('call:answered_elsewhere')
  await a.send('call:cancel', callId)
  expect(a.last().code).toBe('invalid-state')
  await b2.send('rtc:config', callId)
  expect(b2.last().code).toBe('invalid-call')
  await a.send('rtc:config', callId)
  expect(a.last().t).toBe('rtc:config')
  await a.send('media:ready', callId)
  expect(b.last().phase).toBe('connecting')
  await b.send('media:ready', callId)
  expect(a.last().phase).toBe('active')
  expect(a.last().ratePerSecond).toBe('0')
  await a.send('call:end', callId, { reason: 'completed' })
  expect(b.last().reason).toBe('completed')
  await api('callee', '/web/feedback', 'POST', { callId, action: 'report', note: 'Test report' })
  await api('callee', '/web/feedback', 'POST', { callId, action: 'block' })
  expect((await query('select note from web_reports')).rows).toEqual([{ note: 'Test report' }])
  const count = b.packets.length
  async function unreachable(to: string) {
    const id = crypto.randomUUID()
    await a.send('call:invite', id, { to })
    expect(a.last().phase).toBe('calling')
    const real = Date.now
    try {
      const end = real() + CALL.RING_TIMEOUT_MS + 1
      Date.now = () => end
      a.ws.data.lastSeen = end
      await sweep()
    } finally {
      Date.now = real
    }
    expect(a.last().reason).toBe('no_answer')
    expect(a.last().ratePerSecond).toBeUndefined()
  }
  await unreachable(target)
  await unreachable(generateId())
  expect(b.packets.length).toBe(count)
  for (const device of [a, b, b2]) disconnected(device.ws)
})
test.skipIf(!process.env.NOMINO_BROWSER_PATH)(
  'two browsers connect WebRTC, receive audio and hang up a free call',
  async () => {
    const { serveWeb } = await import('../apps/server/src/web/transport.ts')
    const { config } = await import('../apps/server/src/config.ts')
    const { enqueue } = await import('../apps/server/src/web/signaling.ts')
    await query("delete from web_relations where kind='block'")
    await query("insert into web_relations values($1,$2,'contact') on conflict do nothing", [callee, caller])
    const bundle = await Bun.build({
      entrypoints: ['scripts/web-fixtures/media.tsx'],
      target: 'browser',
      minify: true,
      define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
    })
    expect(bundle.success).toBe(true)
    const js = await bundle.outputs.find((f) => f.path.endsWith('.js'))!.text()
    const fixtureApp=Fastify()
    await registerWeb(fixtureApp)
    fixtureApp.get('/web/fixture.js',(_,reply)=>reply.type('text/javascript').send(js))
    for(const user of ['caller','callee']){
      fixtureApp.get('/web/fixture/'+user,(_,reply)=>reply
        .header('set-cookie','__Host-sid='+user+'; Secure; HttpOnly; Path=/; SameSite=Strict')
        .type('text/html').send('<div id="root"></div><script type="module" src="/web/fixture.js"></script>'))
    }
    const service = serveWeb(fixtureApp, 0, '/api')
    const base = service.url.origin.replace('localhost', '127.0.0.1')
    config.allowedOrigins.add(base)
    const timer = setInterval(() => void enqueue(sweep), 200)
    try {

      const run = Bun.spawn(
        [process.env.NODE_BINARY ?? 'node', 'scripts/web-fixtures/browser.mjs', base],
        { stdout: 'inherit', stderr: 'inherit' },
      )
      expect(await run.exited).toBe(0)
    } finally {
      clearInterval(timer)
      await service.stop(true)
      config.allowedOrigins.delete(base)
      await fixtureApp.close()

    }
  },
  90_000,
)

test('HTTP and native devices share answer ownership, both-ready gate and bounded recovery', async () => {
  await query("delete from web_relations")
  await query("insert into web_relations values($1,$2,'contact')", [caller,callee])
  const target=(await api('callee','/web/account')).json().nominoId
  const a=crypto.randomUUID(), b=crypto.randomUUID(), other=crypto.randomUUID()
  let id=crypto.randomUUID()
  const send=async (device:string,t:string,fields:object={})=>{
    const r=await api(device===a?'caller':'callee','/web/signal/send','POST',{device,message:{callId:id,t,...fields}})
    expect(r.statusCode).toBe(200)
    return r.json().packets[0]
  }
  const read=async()=> (await query('select * from web_calls where id=$1',[id])).rows[0] as {rate:string,active_at:Date|null,state:string,reason:string}
  expect((await send(a,'call:invite',{to:target})).phase).toBe('calling')
  expect((await send(a,'call:invite',{to:target})).phase).toBe('calling')
  expect((await send(a,'call:invite',{to:'@other'})).code).toBe('invalid-call')
  expect(String((await read()).rate)).not.toBe('0')
  expect((await send(b,'call:answer')).reason).toBe('failed_lock')
  expect((await send(a,'media:ready')).phase).toBe('ended')
  expect((await read()).active_at).toBeNull()
  await query("insert into web_relations values($1,$2,'contact')", [callee,caller])
  id=crypto.randomUUID()
  await send(a,'call:invite',{to:target})
  expect((await api('callee','/web/signal/invite/'+id)).json().ringing).toBe(true)
  expect((await send(b,'call:answer')).phase).toBe('connecting')
  expect((await send(other,'call:answer')).code).toBe('invalid-call')
  expect((await send(other,'rtc:config')).code).toBe('invalid-call')
  expect((await send(a,'media:ready')).phase).toBe('connecting')
  expect((await send(a,'media:ready')).phase).toBe('connecting')
  expect((await send(b,'media:ready')).phase).toBe('active')
  const flow=async(device:string,sentPackets:number,receivedPackets:number,muted=false)=>
    send(device,'media:health',{status:'healthy',sentPackets,receivedPackets,muted})
  await flow(a,10,10,true)
  await flow(b,10,10)
  await flow(a,20,20,true)
  await flow(b,20,10)
  await flow(a,30,30,true)
  expect((await flow(b,30,10)).restart).toBe(false)
  await flow(a,40,40)
  expect((await flow(b,40,10)).restart).toBe(false)
  await flow(a,50,50)
  expect((await flow(b,50,10)).restart).toBe(true)
  expect((await flow(b,60,60)).restart).toBe(false)
  const started=String((await read()).active_at)
  const real=Date.now, initial=real()
  try {
    Date.now=()=>initial+5000
    await sweep()
    expect((await read()).state).toBe('active')
    Date.now=()=>initial+15000
    const {restore}=await import('../apps/server/src/web/signaling.ts')
    await restore()
    expect((await send(a,'media:health',{status:'healthy'})).status).toBe('reconnecting')
    expect((await send(b,'media:health',{status:'healthy'})).status).toBe('healthy')
    expect(String((await read()).active_at)).toBe(started)
    expect((await send(b,'media:health',{status:'interrupted'})).status).toBe('interrupted')
    Date.now=()=>initial+15000+CALL.RECOVERY_MS+1
    await sweep()
    expect((await read()).reason).toBe('network')
    expect((await send(b,'media:ready')).phase).toBe('ended')
    expect((await api('callee','/web/signal/invite/'+id)).json().ringing).toBe(false)
    const history=(await api('callee','/web/signal/poll?device='+b+'&after=0')).json()
    expect(history.packets.some((p:Packet)=>p.phase==='ringing'||p.phase==='calling')).toBe(false)
  } finally { Date.now=real }
})

test('incoming permissions are enforced without delivering suppressed calls',async()=>{
  const device=crypto.randomUUID(), callId=crypto.randomUUID()
  const to=(await api('callee','/web/account')).json().nominoId
  expect((await api('callee','/web/incoming','PUT',{policy:'nobody'})).statusCode).toBe(200)
  const r=await api('caller','/web/signal/send','POST',{device,message:{t:'call:invite',callId,to}})
  expect(r.json().packets[0].phase).toBe('calling')
  expect(((await query('select callee from web_calls where id=$1',[callId])).rows[0] as {callee:string|null})?.callee).toBeNull()
  await api('caller','/web/signal/send','POST',{device,message:{t:'call:cancel',callId}})
  await api('callee','/web/incoming','PUT',{policy:'everyone'})
})

test('voice notes require opt-in, encrypted upload, recipient receipt and deletion', async () => {
  const { generateKeyPair, exportJWK } = await import('jose')
  const { sealVoiceNote, openVoiceNote } = await import('../packages/shared/src/voice-note.ts')
  const { privateKey, publicKey } = await generateKeyPair('RSA-OAEP-256')
  const key = await exportJWK(publicKey)
  const callId = crypto.randomUUID()
  await query(`insert into web_calls(id,caller,callee,target,rate,state,reason,ended_at)
    values($1,$2,$3,'@callee_b',0,'ended','network',now())`,[callId,caller,callee])
  await query("insert into web_relations values($1,$2,'contact') on conflict do nothing",[callee,caller])
  const getKey = () => api('caller','/web/voice-key/'+callId)
  expect((await getKey()).statusCode).toBe(404)
  expect((await api('callee','/web/voice-key','PUT',{key})).statusCode).toBe(200)
  const data = new Uint8Array([1,2,3,4])
  const message = await sealVoiceNote(callId, (await getKey()).json().key, data, true)
  const upload = (overrides:object) => api('caller','/web/voice-note','PUT',{...message,expiresIn:300,...overrides})
  expect((await upload({consent:false})).statusCode).toBe(400)
  expect((await upload({envelope:'plaintext'})).statusCode).toBe(400)
  expect((await upload({})).json().status).toBe('queued')
  expect((await upload({})).statusCode).toBe(409)
  const get = (user:string) => api(user,'/web/voice-note/'+callId)
  expect((await get('caller')).json().envelope).toBeNull()
  expect(await openVoiceNote(callId, privateKey, (await get('callee')).json().envelope)).toEqual(data)
  const action = (user:string,action:string) => api(user,'/web/voice-note/action','POST',{callId,action})
  expect((await action('caller','received')).statusCode).toBe(404)
  expect((await action('callee','received')).json().status).toBe('delivered')
  expect((await get('caller')).json().status).toBe('delivered')
  expect((await action('caller','delete')).json().status).toBe('deleted')
  expect((await get('callee')).statusCode).toBe(404)
  expect((await upload({})).statusCode).toBe(409)
  const second=crypto.randomUUID()
  await query(`insert into web_calls(id,caller,callee,target,rate,state,reason,ended_at)
    values($1,$2,$3,'@callee_b',0,'ended','no_answer',now())`,[second,caller,callee])
  const next=await sealVoiceNote(second, key, data, true)
  expect((await upload(next)).statusCode).toBe(200)
  await query("update voice_notes set expires_at=now()-interval '1 second' where call_id=$1",[second])
  expect((await api('callee','/web/voice-note/'+second)).statusCode).toBe(404)
  const { purgeNotes }=await import('../apps/server/src/web/voice-notes.ts')
  await purgeNotes()
  expect((await query('select 1 from voice_notes where call_id=$1',[second])).rows.length).toBe(0)
  expect((await upload(next)).statusCode).toBe(409)
})

test('android registration requires a session, rotates and signs out',async()=>{
  const device=crypto.randomUUID()
  const register=(user:string,token:string|null)=>api(user,'/web/android-push','PUT',{device,token})
  expect((await register('missing','a'.repeat(100))).statusCode).toBe(401)
  expect((await register('caller','bad')).statusCode).toBe(400)
  expect((await register('caller','a'.repeat(100))).json().registered).toBe(true)
  expect((await register('caller','b'.repeat(100))).json().registered).toBe(true)
  expect((await query('select token from android_push where device=$1',[device])).rows).toEqual([{token:'b'.repeat(100)}])
  expect((await register('caller',null)).json().registered).toBe(false)
  expect((await query('select token from android_push where device=$1',[device])).rows).toEqual([])
})

test('a scoped free pass hides the permanent identity and revocation wins before answer',async()=>{
  await query("delete from web_relations")
  const target=(await api('caller','/web/account')).json().nominoId
  const permanent=(await api('callee','/web/account')).json().nominoId
  await api('callee','/web/incoming','PUT',{policy:'contacts'})
  expect((await api('caller','/web/lookup/'+permanent)).json().exists).toBe(false)
  const issue=await api('callee','/web/voice-pass','POST',{action:'issue',target,free:true,seconds:300})
  expect(issue.statusCode).toBe(200)
  const {alias}=issue.json()
  expect(alias).not.toBe(permanent)
  const lookup=await api('caller','/web/lookup/'+alias)
  expect(lookup.json().nominoId).toBe(alias)
  expect(lookup.body.includes(permanent)).toBe(false)
  expect((await api('callee','/web/lookup/'+alias)).json().exists).toBe(false)
  const callId=crypto.randomUUID()
  const send=(user:string,t:string)=>api(user,'/web/signal/send','POST',{
    device:crypto.randomUUID(),message:{callId,t,...(t==='call:invite'?{to:alias}:{})}})
  expect((await send('caller','call:invite')).json().packets[0].phase).toBe('calling')
  expect((await api('callee','/web/signal/invite/'+callId)).json().ringing).toBe(true)
  await api('callee','/web/voice-pass','POST',{action:'revoke',alias})
  expect((await send('callee','call:answer')).json().packets[0].reason).toBe('no_answer')
  expect((await api('caller','/web/lookup/'+alias)).json().exists).toBe(false)
  const history=(await api('caller','/web/recents')).json()
  expect(history.find((c:{id:string})=>c.id===callId).peer).toBe(alias)
  await api('callee','/web/incoming','PUT',{policy:'everyone'})
})

test('expiry suppresses a late ring even after a second migration and a cold restore',async()=>{
  await pg.exec(await readFile(new URL('../apps/server/src/ledger/schema.sql', import.meta.url),'utf8'))
  const device=crypto.randomUUID(),id=crypto.randomUUID(),receiver=crypto.randomUUID()
  const to=(await api('callee','/web/account')).json().nominoId
  await api('caller','/web/signal/send','POST',{device,message:{t:'call:invite',callId:id,to}})
  expect((await api('callee','/web/signal/invite/'+id)).json().ringing).toBe(true)
  await query('update web_calls set deadline_ms=0 where id=$1',[id])
  expect((await api('callee','/web/signal/invite/'+id)).json().ringing).toBe(false)
  const {restore}=await import('../apps/server/src/web/signaling.ts')
  await restore()
  const poll=await api('callee','/web/signal/poll?device='+receiver+'&after=0')
  expect(poll.json().packets.find((p:{callId:string})=>p.callId===id)?.reason).toBe('no_answer')
  const late=await api('callee','/web/signal/send','POST',{device:receiver,message:{t:'call:answer',callId:id}})
  expect(late.json().packets[0].phase).toBe('ended')
})

test('Lab bounds, device isolation, explicit consent, zero settlement and capped duration', async () => {
  const a=crypto.randomUUID(), b=crypto.randomUUID(), other=crypto.randomUUID()
  await query("update web_calls set created_at=now()-interval '1 day'")
  await query('delete from web_relations')
  await query("update users set rate_confirmed=true, incoming_policy='everyone', rate_per_second=10000")
  const settings=(who:string,device:string,budget:number|null,receive=false)=>
    api(who,'/web/lab','PUT',{device,budget,receive})
  for(const amount of [0,99999,100000.1,50000001])
    expect((await settings('caller',a,amount)).statusCode).toBe(400)
  for(const amount of [50000000,null,100000])
    expect((await settings('caller',a,amount)).json().budget).toBe(amount)
  expect((await api('caller','/web/lab?device='+other)).json().budget).toBeNull()
  const to=(await api('callee','/web/account')).json().nominoId
  let callId=crypto.randomUUID()
  const send=async(device:string,t:string,extra={})=>(await api(device===a?'caller':'callee',
    '/web/signal/send','POST',{device,message:{t,callId,...extra}})).json().packets[0]
  const dial=(budget=100000)=>send(a,'call:invite',{to,lab:{budget,rate:10000}})
  expect((await dial(200000)).code).toBe('check-lab-budget')
  expect((await dial()).code).toBe('lab-unavailable')
  await settings('callee',b,null,true)
  expect((await dial()).labBudget).toBe(100000)
  expect((await send(other,'call:answer')).code).toBe('invalid-call')
  await settings('callee',b,null,false)
  expect((await send(b,'call:answer')).reason).toBe('no_answer')
  await settings('callee',b,null,true)
  callId=crypto.randomUUID()
  expect((await dial()).phase).toBe('calling')
  expect((await send(b,'call:answer')).phase).toBe('connecting')
  await send(a,'media:ready')
  const active=await send(b,'media:ready')
  expect(active.phase).toBe('active')
  expect(active.ratePerSecond).toBe('0')
  expect(active.expiresAt-Date.now()).toBeLessThanOrEqual(10000)
  expect(active.expiresAt-Date.now()).toBeGreaterThan(8000)
  await query('update web_calls set deadline_ms=0 where id=$1',[callId])
  expect((await send(a,'media:ready')).reason).toBe('completed')
  expect((await dial()).phase).toBe('ended')
  callId=crypto.randomUUID()
  expect((await dial()).phase).toBe('calling')
  await settings('caller',a,null)
  expect((await send(b,'call:answer')).reason).toBe('no_answer')
})
