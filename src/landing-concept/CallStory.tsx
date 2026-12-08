import { useMediaQuery, useMotionPreference } from './useMediaQuery'
import { useRef, useState } from 'react'
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'framer-motion'
import { ArrowDownLeft, ArrowUpRight, Check, CheckCheck, Mic, Phone, PhoneOff, Search } from 'lucide-react'

const chapters=[
  {title:'Find your person.',lead:'Choose a contact',copy:'A Nomino ID or handle takes you straight to the person you want to call.'},
  {title:'Hear the hello.',lead:'Connect',copy:'Answer in the browser. The call timer starts once the audio connection is ready.'},
  {title:'Keep the details.',lead:'See the receipt',copy:'When you hang up, Calls keeps the duration and outcome together in one place.'},
]
const ease=[.22,1,.36,1] as const
function StoryScreen({index}:{index:number}) {
  if(index===0)return <><div className="ns-appbar">Contacts <Search size={17}/></div><div className="ns-search"><Search size={15}/> @lara</div>
    <div className="ns-person"><span className="ns-icon">L</span><div><b>Lara</b><small>@lara</small></div><Phone size={17}/></div>
    <div className="ns-person ns-person-faint"><span className="ns-icon">A</span><div><b>Ada</b><small>@ada</small></div><Phone size={17}/></div></>
  if(index===1)return <><div className="ns-appbar">Voice call <span className="ns-live">Connected</span></div><div className="ns-onair"><div className="ns-halo">L</div><b>@lara</b><strong>02:14</strong><div className="ns-levels">{Array.from({length:29},(_,i)=><i key={i} style={{height:8+26*Math.abs(Math.sin(i*1.37)),animationDelay:-(i%8)*.09+'s'}}/>)}</div><div className="ns-call-buttons"><Mic size={15}/><PhoneOff size={15}/></div></div></>
  return <><div className="ns-appbar">Call receipt <CheckCheck size={19}/></div><div className="ns-complete"><Check size={21}/></div><div className="ns-receipt-title">Call completed</div>
    <dl className="ns-receipt">{[['Contact','@lara'],['Duration','02:14'],['Total','Free']].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></>
}
export function CallStory(){
  const section=useRef<HTMLElement>(null)
  const [active,setActive]=useState(0)
  const reduce=useMotionPreference()
  const compact=useMediaQuery('(max-height: 560px)')
  const {scrollYProgress}=useScroll({target:section,offset:['start 78px','end end']})
  useMotionValueEvent(scrollYProgress,'change',v=>{if(!compact)setActive(Math.min(2,Math.max(0,Math.floor(v*3))))})
  function go(i:number){
    if(compact){setActive(i);return}
    if(!section.current)return
    const rect=section.current.getBoundingClientRect()
    const span=Math.max(0,rect.height-window.innerHeight+78)
    const position=window.scrollY+rect.top-78+span*(i+.45)/3
    window.scrollTo({top:position,behavior:reduce?'instant':'smooth'})
  }
  return <section className="ns-story" id="how" ref={section} aria-label="How a call works">
    <div className="ns-sticky"><div className="ns-copy"><span className="nc-label"><span className="nc-dash"/> How it works</span>
      <div className="ns-copy-stage"><AnimatePresence mode="wait" initial={false}><motion.div key={active} initial={{opacity:0,y:reduce?0:22}} animate={{opacity:1,y:0}} exit={{opacity:0,y:reduce?0:-18}} transition={{duration:reduce?0:.28,ease}}>
        <h2>{chapters[active].title}</h2><p>{chapters[active].copy}</p>
      </motion.div></AnimatePresence></div>
      <nav aria-label="Call walkthrough">{chapters.map((c,i)=><button key={c.lead} onClick={()=>go(i)} aria-current={i===active?'step':undefined}><span>{'0'+(i+1)}</span>{c.lead}<ArrowUpRight size={14}/></button>)}</nav>
    </div><div className={'ns-stage ns-stage-'+active}>
      <div className="ns-orbit"/><div className="ns-orbit ns-orbit-two"/>
      <div className="ns-screen"><AnimatePresence mode="wait" initial={false}><motion.div key={active} className="ns-screen-inner"
        initial={{opacity:0,y:reduce?0:25,scale:reduce?1:.96}} animate={{opacity:1,y:0,scale:1}} exit={{opacity:0,y:reduce?0:-18,scale:reduce?1:1.035}} transition={{duration:reduce?0:.32,ease}}><StoryScreen index={active}/></motion.div></AnimatePresence></div>
      <div className="ns-stage-foot"><ArrowDownLeft size={14}/> Sample call <span>{'0'+(active+1)} / 03</span></div>
    </div></div>
  </section>
}
