import { purgeNotes } from './voice-notes.ts'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { CALL } from '../../../../packages/shared/src/config/call.ts'
import { db, kv } from '../db/index.ts'
import { dispatch, inbox, sweepCalls } from './call-service.ts'
import { signalMessage } from './messages.ts'

export function registerHttpSignaling(app: FastifyInstance,
  signed: (req: FastifyRequest, reply: FastifyReply) => Promise<void>) {
  // Per-account, device-bound consent to zero-charge test calls. No wallet access.
  app.put('/web/lab',{preHandler:signed},async(req,reply)=>{
    const parsed=z.object({device:z.uuid(),receive:z.boolean(),
      budget:z.int().min(100000).max(50000000).nullable()}).strict().safeParse(req.body)
    if(!parsed.success) return reply.code(400).send({error:'invalid-lab-settings'})
    const {device,receive,budget}=parsed.data
    await db().query(`insert into web_lab_settings(owner,device,receive,budget) values($1,$2,$3,$4)
      on conflict(owner) do update set device=$2,receive=$3,budget=$4`,
      [req.session!.userId,device,receive,budget])
    return parsed.data
  })
  app.get('/web/lab',{preHandler:signed},async(req,reply)=>{
    const q=z.object({device:z.uuid()}).safeParse(req.query)
    if(!q.success) return reply.code(400).send({error:'invalid-device'})
    const row=(await db().query('select receive,budget from web_lab_settings where owner=$1 and device=$2',
      [req.session!.userId,q.data.device])).rows[0]
    return {receive:row?.receive??false,budget:row?.budget?Number(row.budget):null}
  })
  app.get('/web/signal/poll',{preHandler:signed},async(req,reply)=>{
    const q=z.object({device:z.uuid(),after:z.coerce.number().int().nonnegative().default(0)}).safeParse(req.query)
    if(!q.success) return reply.code(400).send({error:'invalid-device'})
    const uid=req.session!.userId
    await kv().set('presence:'+uid,'1','EX',CALL.PRESENCE_TTL_MS/1000)
    await sweepCalls([uid])
    if(Math.random()<0.02) {
      await purgeNotes()
      await db().query("delete from web_signals where created_at < now()-interval '2 minutes'")
    }
    return inbox(uid,q.data.device,q.data.after)
  })
  app.get('/web/signal/invite/:id',{preHandler:signed},async(req,reply)=>{
    const id=z.uuid().safeParse((req.params as {id:string}).id)
    if(!id.success) return reply.code(400).send({error:'invalid-call'})
    const {rows}=await db().query(`select deadline_ms from web_calls where id=$1 and callee=$2
      and state in ('calling','ringing') and deadline_ms>$3`,[id.data,req.session!.userId,Date.now()])
    reply.header('Cache-Control','no-store')
    return {ringing:!!rows.length, expiresAt:Number(rows[0]?.deadline_ms??0)}
  })
  app.post('/web/signal/send',{preHandler:signed,bodyLimit:40*1024},async(req,reply)=>{
    const parsed=z.object({device:z.uuid(),message:signalMessage}).strict().safeParse(req.body)
    if(!parsed.success) return reply.code(400).send({error:'bad-request'})
    return {packets:await dispatch(req.session!.userId,parsed.data.device,parsed.data.message)}
  })
}
