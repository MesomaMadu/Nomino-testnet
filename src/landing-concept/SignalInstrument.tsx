import { useMotionPreference } from './useMediaQuery'
import { useEffect, useRef, useState } from 'react'
import { Grip, Pause, Play, Waves } from 'lucide-react'

import loopImage from './voice-loop.webp'

type Shape = 'Loop' | 'Wave'
const ribs = 124
const ring = Array.from({ length: 45 }, (_, i) => {
  const angle = i * Math.PI * 2 / 44
  return [Math.cos(angle), Math.sin(angle)]
})
const ribAngles = Array.from({length: ribs}, (_,i) => i / ribs * Math.PI * 2)
const mix = (a:number,b:number,t:number) => a + (b-a)*t

// Project each voice coil into screen space and paint from back to front.
function paint(ctx:CanvasRenderingContext2D, width:number, height:number, time:number, morph:number, turn:number) {
  ctx.clearRect(0,0,width,height)
  const azimuth = -.38 + .43*Math.sin(time*.58) + turn
  const tilt = -.69 + .14*Math.cos(time*.68)
  const ca = Math.cos(azimuth), sa = Math.sin(azimuth), ct = Math.cos(tilt), st = Math.sin(tilt)
  const roll = -.24 + .09*Math.sin(time*.77)
  const cr = Math.cos(roll), sr = Math.sin(roll)
  const scale = Math.min(width*.203,height*.246)
  const project = (x:number,y:number,z:number) => {
    const xx = x*ca+z*sa, zz = z*ca-x*sa
    const yy = y*ct-zz*st, depth = zz*ct+y*st
    const lens = 6.8/(6.8-depth)
    return [width*.5+(xx*cr-yy*sr)*scale*lens,height*.49+(xx*sr+yy*cr)*scale*lens,depth]
  }
  const coils = ribAngles.map((a,i)=>{
    const radial = 1.28+.12*Math.cos(3*a-time*.8)
    const nx=Math.cos(a), ny=Math.sin(a)
    const radius=.30+.13*(1+Math.sin(2*a+time*.9))
    const f=i/(ribs-1)
    const wx=3.5*(f-.5), wy=.39*Math.sin(f*Math.PI*3.6-time*1.2)
    const amplitude=.09+.50*Math.sin(Math.PI*f)**.8*(.64+.36*Math.sin(f*13+time*2))
    const cx=mix(radial*nx,wx,morph),cy=mix(radial*ny,wy,morph)
    const cz=mix(.42*Math.sin(a*2+time*.65),.14*Math.cos(f*10+time),morph)
    return {cx,cy,cz,nx,ny,radius,amplitude,f,depth:project(cx,cy,cz)[2]}
  }).sort((a,b)=>a.depth-b.depth)
  for(const r of coils){
    ctx.beginPath()
    ring.forEach(([cv,sv],j)=>{
      const x=r.cx+mix(r.radius*cv*r.nx,.20*r.amplitude*cv,morph)
      const y=r.cy+mix(r.radius*cv*r.ny,r.amplitude*cv,morph)
      const z=r.cz+mix(r.radius*sv,r.amplitude*sv,morph)
      const [px,py]=project(x,y,z)
      if(j===0) ctx.moveTo(px,py); else ctx.lineTo(px,py)
    })
    ctx.closePath()
    const blend=.5+.5*Math.sin(r.f*2*Math.PI+.4)
    const front=Math.max(0,Math.min(1,.50+r.depth*.31))
    const color=[mix(72,105,blend),mix(152,245,blend),mix(255,198,blend)]
    const rgb=color.map(c=>Math.round(c*(.55+.45*front))).join(',')
    ctx.fillStyle='rgba(20,38,55,.15)'
    ctx.fill()
    ctx.lineWidth=1.15+1.15*front
    ctx.strokeStyle='rgba('+rgb+','+(.67+.33*front)+')'
    ctx.stroke()
  }
}
export function SignalInstrument(){
  const [shape,setShape]=useState<Shape>('Loop')
  const [paused,setPaused]=useState(false)
  const reduce=useMotionPreference()
  const canvas=useRef<HTMLCanvasElement>(null)
  const controller=useRef({shape:'Loop' as Shape,paused:false,reduce:false,target:0,redraw:()=>{}})
  useEffect(()=>{
    Object.assign(controller.current,{shape,paused,reduce:!!reduce})
    controller.current.redraw()
  },[shape,paused,reduce])
  useEffect(()=>{
    const el=canvas.current
    const ctx=el?.getContext('2d')
    if(!el||!ctx) return
    let frame=0, last=0, time=.6, morph=0, turn=0, width=0, height=0, visible=true
    const state=controller.current
    function schedule(){if(!frame && visible && !document.hidden)frame=requestAnimationFrame(draw)}
    function draw(now:number){
      frame=0
      const dt=Math.min(.05,(now-last)/1000 || .016)
      if(now-last<30){schedule();return}
      last=now
      if(!state.paused&&!state.reduce)time+=dt
      const goal=state.shape==='Wave'?1:0
      const smoothing=state.reduce ? 1 : 1-Math.exp(-dt*7)
      morph=mix(morph,goal,smoothing)
      turn=mix(turn,state.target,smoothing)
      if(width&&height)paint(ctx!,width,height,time,morph,turn)
      if((!state.paused&&!state.reduce)||Math.abs(goal-morph)>.001||Math.abs(state.target-turn)>.001)schedule()
    }
    function resize(){
      const rect=el!.getBoundingClientRect()
      width=rect.width;height=rect.height
      const dpr=Math.min(1.75,window.devicePixelRatio||1)
      el!.width=Math.round(width*dpr);el!.height=Math.round(height*dpr)
      ctx!.setTransform(dpr,0,0,dpr,0,0);schedule()
    }
    const size=new ResizeObserver(resize)
    const observer=new IntersectionObserver(([e])=>{visible=e.isIntersecting;if(visible)schedule()})
    state.redraw=schedule;size.observe(el);observer.observe(el);resize()
    document.addEventListener('visibilitychange',schedule)
    return ()=>{cancelAnimationFrame(frame);observer.disconnect();size.disconnect();state.redraw=()=>{};document.removeEventListener('visibilitychange',schedule)}
  },[])
  const drag=useRef<{x:number;start:number}|null>(null)
  function rotate(delta:number){controller.current.target+=delta;controller.current.redraw()}
  return <div className="nc-instrument">
    <div className="nc-instrument-top"><span><Waves size={17}/> Voice signal</span>{!reduce&&<button type="button" aria-label={paused?'Play motion':'Pause motion'} onClick={()=>setPaused(!paused)}>{paused?<Play size={14}/>:<Pause size={14}/>}</button>}</div>
    <canvas ref={canvas} tabIndex={0} aria-label="Voice sculpture. Drag or use the left and right arrow keys to rotate."
      onPointerDown={e=>{drag.current={x:e.clientX,start:controller.current.target};e.currentTarget.setPointerCapture(e.pointerId)}}
      onPointerMove={e=>{if(drag.current){controller.current.target=drag.current.start+(e.clientX-drag.current.x)*.012;controller.current.redraw()}}}
      onLostPointerCapture={()=>{drag.current=null}}
      onPointerUp={e=>e.currentTarget.releasePointerCapture(e.pointerId)}
      onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();rotate(e.key==='ArrowLeft'?-.3:.3)}}}>
      <img src={loopImage} alt="A ribbed mint and blue voice loop"/>
    </canvas>
    <div className="nc-instrument-bottom"><div className="nc-shapes" aria-label="Signal shape">{(['Loop','Wave'] as const).map(s=><button type="button" key={s} aria-pressed={s===shape} onClick={()=>setShape(s)}>{s}</button>)}</div><span><Grip size={14}/> Drag to rotate</span></div>
  </div>
}
