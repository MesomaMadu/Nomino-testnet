import { useMotionPreference } from './useMediaQuery'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowDown, ArrowDownLeft, ArrowUpRight, AudioLines, ChevronRight, CircleDollarSign, History, LockKeyhole, Minus, Phone, Play, Plus, Square, Wallet } from 'lucide-react'
import { AnimatePresence, MotionConfig, motion, useScroll, useTransform } from 'framer-motion'
import { Logo } from '@/ui/kit'
import { SignalInstrument } from './SignalInstrument'
import { CallStory } from './CallStory'
import '../index.css'
import './style.css'
import './motion.css'

const questions = [
  ['What do I need to start?', 'Open the web app, sign in with Google or email, choose a username, and set up your wallet. You can call from your browser.'],
  ['Are test calls free?', 'A person who saves your Nomino ID or handle as a contact can receive your call for free. Both people should have Nomino open and microphone access enabled.'],
  ['Is this real money?', 'Nomino currently runs on Arc Testnet. The wallet uses test USDC. Paid calls are awaiting testnet verification.'],
  ['Can I try the mobile app?', 'The iPhone and Android apps are coming later. You can use the web app in your browser today.'],
]
const formatTime = (s: number) => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
function AppLink({ children = 'Open web app', light = false }: { children?: string; light?: boolean }) {
  return <a className={'nc-action' + (light ? ' nc-action-light' : '')} href="/app">{children}<ArrowUpRight size={17}/></a>
}
function Wave({ active = false }: {active?: boolean}) {
  return <div className={'nc-wave' + (active ? ' is-playing' : '')} aria-hidden="true">{Array.from({length:42},(_,i) =>
    <i key={i} style={{height: (12 + 40 * Math.abs(Math.sin(i*.28)) * (.2 + .8 * Math.abs(Math.sin(i*1.71))))+'px',animationDelay:(i%9)*-.12+'s'}}/>)}</div>
}
function Reveal({children, className}: {children:ReactNode; className?:string}) {
  const ref=useRef<HTMLDivElement>(null)
  const reduce=useMotionPreference()
  const { scrollYProgress }=useScroll({target:ref,offset:['start end','end start']})
  const opacity=useTransform(scrollYProgress,[0,.18,.80,1],[.04,1,1,.08])
  const y=useTransform(scrollYProgress,[0,.2,.8,1],[35,0,0,-24])
  return <motion.div ref={ref} className={className} style={reduce ? {} : {opacity,y}}>{children}</motion.div>
}
function Hero() {
  const {scrollY}=useScroll()
  const reduce=useMotionPreference()
  const fade=useTransform(scrollY,[0,370],[1,.12])
  const y=useTransform(scrollY,[0,500],[0,75])
  return <section className="nc-hero"><div className="nc-wrap nc-hero-grid">
    <motion.div className="nc-hero-text" style={reduce?{}:{opacity:fade,y}}>
      <span className="nc-label"><span className="nc-dot"/>Live on Arc Testnet</span>
      <h1 aria-label="Talk by the second."><span className="nc-mask"><span>Talk by</span></span><span className="nc-mask"><span>the <em>second.</em></span></span></h1>
      <p>Make voice calls with a Nomino ID. Keep your contacts, wallet and call history together.</p>
      <div className="nc-actions"><AppLink/><a className="nc-text-link" href="#experience">Try the demo <ArrowDown size={15}/></a></div>
    </motion.div><SignalInstrument/>
  </div></section>
}
const views = ['Call', 'Wallet', 'History'] as const
type View = typeof views[number]
function Experience() {
  const [view,setView] = useState<View>('Call')
  const reduce = useMotionPreference()
  const [seconds,setSeconds] = useState(0)
  const [running,setRunning] = useState(false)
  const [estimateSeconds,setEstimateSeconds] = useState(60)
  const [lastCall,setLastCall] = useState<number | null>(null)
  useEffect(()=>{
    if (!running) return
    const started = Date.now()
    const timer=window.setInterval(()=>setSeconds(Math.floor((Date.now()-started)/1000)),200)
    return ()=>clearInterval(timer)
  },[running])
  function toggleCall() {
    if(running){setLastCall(seconds);setRunning(false)}
    else {setSeconds(0);setRunning(true)}
  }
  return <section className="nc-experience" id="experience">
    <Reveal className="nc-section-intro"><div><span className="nc-label"><span className="nc-dash"/>The experience</span><h2>One call.<br/><em>Every detail.</em></h2></div>
    <p>Follow a sample call from the first second to the last. Switch views to see the wallet and call history.</p></Reveal>
    <Reveal className="nc-console">
      <div className="nc-console-menu"><div className="nc-console-brand"><AudioLines size={22}/><span>Nomino</span></div>
        <nav aria-label="Product demonstration">{views.map((v,i)=>{const Icon=[Phone,Wallet,History][i];return <button type="button" key={v} aria-pressed={view===v} onClick={()=>setView(v)}><Icon size={17}/>{v}<ChevronRight size={15}/></button>})}</nav>
        <span className="nc-console-meta"><span className="nc-dot"/> Interactive demo</span>
      </div>
      <AnimatePresence mode="wait" initial={false}><motion.div className="nc-panel" key={view} initial={{opacity:0,x:reduce?0:18}} animate={{opacity:1,x:0}} exit={{opacity:0,x:reduce?0:-18}} transition={{duration:reduce?0:.24}}>
        <div className="nc-panel-head"><span>{view === 'Call' ? 'Voice session' : view === 'Wallet' ? 'Testnet wallet' : 'Call history'}</span><span className="nc-network">Arc Testnet</span></div>
        {view==='Call' ? <div className="nc-demo-call"><div className="nc-avatar">L</div><div className="nc-person">@lara</div><span className="nc-sub">{running?'Demo call in progress':lastCall!==null?'Demo call ended':'Free contact call'}</span><Wave active={running}/><strong className="nc-timer">{formatTime(seconds)}</strong><button className="nc-demo-btn" onClick={toggleCall}>{running?<Square size={13}/>:<Play size={14}/>} {running?'End demo call':'Start demo call'}</button></div>
        : view==='Wallet'?<div className="nc-wallet"><span className="nc-sub">Sample wallet balance</span><strong>24.60 <small>USDC</small></strong><div className="nc-ledger"><span><LockKeyhole size={16}/> Locked for this call</span><b>0.00 USDC</b></div><div className="nc-ledger"><span><CircleDollarSign size={16}/> Cost of a contact call</span><b>Free</b></div>
        <div className="nc-estimate"><label htmlFor="sample-duration">Sample paid call <strong>{formatTime(estimateSeconds)}</strong></label>
          <input id="sample-duration" type="range" min="0" max="300" step="1" value={estimateSeconds} onChange={e=>setEstimateSeconds(Number(e.target.value))} aria-valuetext={estimateSeconds+' seconds'}/>
          <div><span>At 0.0042 USDC / sec</span><output htmlFor="sample-duration">{(estimateSeconds*.0042).toFixed(4)} USDC</output></div>
        </div></div>
        : <div className="nc-history">{[[lastCall===null?'@ada':'@lara',lastCall===null?'Earlier today':'Just now',lastCall===null?'02:14':formatTime(lastCall)],['@tobi','Yesterday','04:32'],['@lara','Yesterday','01:08']].map(([name,date,duration],i)=><div key={i}><span className="nc-history-icon"><ArrowDownLeft size={17}/></span><span><b>{name}</b><small>{date}</small></span><strong>{duration}</strong></div>)}</div>}
      </motion.div></AnimatePresence>
    </Reveal>
  </section>
}
function Concept() {
  const [open,setOpen] = useState<number | null>(0)
  const reduce=useMotionPreference()
  const {scrollYProgress}=useScroll()
  return <div className="nc" id="top"><motion.div className="nc-reading" aria-hidden="true" style={{scaleX:scrollYProgress}}/>
    <header className="nc-header"><div className="nc-wrap nc-nav"><a href="#top" aria-label="Nomino home"><Logo size={31}/></a><nav aria-label="Page sections"><a href="#experience">Experience</a><a href="#how">How it works</a><a href="#faq">FAQ</a></nav><AppLink/></div></header>
    <main>
      <Hero/>
      <div className="nc-tech"><div className="nc-wrap"><span>Built with</span><strong>Arc</strong><strong><CircleDollarSign/> USDC</strong><strong>Privy</strong><strong><AudioLines/> WebRTC</strong></div></div>
      <div className="nc-wrap"><Experience/>
      <CallStory/>
      <section id="faq"><Reveal className="nc-faq"><div><span className="nc-label"><span className="nc-dash"/>FAQ</span><h2>Good<br/><em>questions.</em></h2></div><div className="nc-questions">{questions.map(([q,a],i)=><div key={q}><button aria-expanded={open===i} aria-controls={'answer-'+i} onClick={()=>setOpen(open===i?null:i)}>{q}{open===i?<Minus/>:<Plus/>}</button><AnimatePresence initial={false}>{open===i && <motion.div id={'answer-'+i} initial={{height:0,opacity:0}} animate={{height:'auto',opacity:1}} exit={{height:0,opacity:0}} transition={{duration:reduce?0:.28}} style={{overflow:'hidden'}}><p>{a}</p></motion.div>}</AnimatePresence></div>)}</div></Reveal></section>
      <section className="nc-cta"><div><h2>Ready to talk?</h2><p>Start with a free contact call on Arc Testnet.</p></div><AppLink light/></section>
      </div>
    </main><footer className="nc-wrap nc-footer"><Logo size={26}/><span>Testnet only · No real funds</span><a href="#top">Back to top ↑</a></footer>
  </div>
}
createRoot(document.getElementById('root')!).render(<MotionConfig reducedMotion="user"><Concept/></MotionConfig>)
