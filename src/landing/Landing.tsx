import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from 'framer-motion'
import { ArrowRight, Check, EyeOff, Lock, Minus, Plus, RotateCcw, ShieldCheck, Smartphone, Timer, Zap } from 'lucide-react'
import { Logo } from '@/ui/kit'
import { EASE } from '@/ui/motion'
import { LINKS, appLinkProps } from '@/landing/config'
import { PhoneFrame } from '@/landing/PhoneFrame'
import { CallScreen, CallsScreen, HomeScreen, WalletScreen } from '@/landing/screens'

/** The Nomino landing page. Download links come from `config.ts`; until they are set the store buttons say "Coming soon". */

const wrap = 'mx-auto w-full max-w-[1120px] px-5'
const gradientText = 'bg-gradient-to-r from-[#1fc795] via-[#3b82f6] to-[#2563eb] bg-clip-text text-transparent'

/** Which way the page is being scrolled: 1 going down, -1 coming back up. Sections fade in from that side. */
const ScrollDirection = createContext<1 | -1>(1)

function ScrollDirectionProvider({ children }: { children: ReactNode }) {
  const { scrollY } = useScroll()
  const [dir, setDir] = useState<1 | -1>(1)
  useEffect(() => {
    let last = scrollY.get()
    return scrollY.on('change', (y) => {
      const delta = y - last
      if (Math.abs(delta) < 4) return
      last = y
      setDir(delta > 0 ? 1 : -1)
    })
  }, [scrollY])
  return <ScrollDirection.Provider value={dir}>{children}</ScrollDirection.Provider>
}

const fade = {
  hidden: (dir: number) => ({ opacity: 0, y: dir * 28 }),
  show: { opacity: 1, y: 0 },
}

/**
 * Fades its content in as it scrolls into view, from below when scrolling down and from above when scrolling back up,
 * and fades it out again as it leaves, so it plays every time, in both directions.
 */
function InView({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const dir = useContext(ScrollDirection)
  return (
    <motion.div
      className={className}
      custom={dir}
      variants={fade}
      initial="hidden"
      whileInView="show"
      viewport={{ once: false, amount: 0.2, margin: '0px 0px -40px 0px' }}
      transition={{ duration: 0.7, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  )
}

function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-mute">{children}</p>
}

/** A store button. With no link yet it shows "Coming soon" and does nothing. */
function StoreButton({ label, href }: { label: string; href: string | null }) {
  const body = (
    <>
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/12 text-white">
        <Smartphone size={20} />
      </span>
      <span className="text-left leading-tight">
        <span className="block text-[11px] text-white/70">{href ? 'Download for' : 'Coming soon to'}</span>
        <span className="block text-[17px] font-semibold text-white">{label}</span>
      </span>
    </>
  )
  const cls = 'flex h-14 items-center gap-3 rounded-2xl bg-ink px-4 pr-6 shadow-[0_10px_24px_-10px_rgba(29,35,48,0.6)] transition active:scale-[0.98]'
  return href ? (
    <a href={href} className={cls}>
      {body}
    </a>
  ) : (
    <button type="button" aria-disabled="true" title="Coming soon" onClick={(e) => e.preventDefault()} className={`${cls} cursor-default`}>
      {body}
    </button>
  )
}

function Nav() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 px-4 pt-4">
      <div className="mx-auto flex h-16 max-w-[1040px] items-center justify-between rounded-full border border-white/70 bg-white/70 pl-5 pr-2.5 shadow-[0_8px_30px_rgba(30,50,90,0.08)] backdrop-blur-xl">
        <a href="#top" aria-label="Nomino home">
          <Logo size={30} />
        </a>
        <nav className="hidden items-center gap-8 text-[15px] font-medium text-body md:flex" aria-label="Sections">
          <a href="#features" className="hover:text-ink">
            Features
          </a>
          <a href="#how" className="hover:text-ink">
            How it works
          </a>
          <a href="#safety" className="hover:text-ink">
            Safety
          </a>
          <a href="#faq" className="hover:text-ink">
            FAQ
          </a>
        </nav>
        <div className="flex items-center gap-2">
          <a href={LINKS.app} {...appLinkProps} className="hidden h-11 items-center rounded-full px-4 text-[15px] font-semibold text-ink sm:flex">
            Open web app
          </a>
          <a href="#download" className="flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-[15px] font-semibold text-white">
            Get the app
            <ArrowRight size={16} />
          </a>
        </div>
      </div>
    </header>
  )
}

function Chip({ icon, title, value, className, delay = 0 }: { icon: ReactNode; title: string; value: string; className: string; delay?: number }) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      className={`absolute z-20 hidden items-center gap-3 rounded-2xl border border-white/80 bg-white/75 px-3.5 py-3 shadow-[0_18px_40px_-14px_rgba(30,50,90,0.25)] backdrop-blur-xl md:flex ${className}`}
      initial={{ opacity: 0, scale: 0.9 }}
      animate={reduce ? { opacity: 1, scale: 1 } : { opacity: 1, scale: 1, y: [0, -8, 0] }}
      transition={{
        opacity: { duration: 0.5, delay: 0.7 + delay },
        scale: { duration: 0.5, delay: 0.7 + delay },
        y: { duration: 5 + delay * 3, repeat: Infinity, ease: 'easeInOut', delay },
      }}
    >
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-mint to-[#3b82f6] text-white">{icon}</span>
      <span>
        <span className="block text-[12px] text-mute">{title}</span>
        <span className="block text-[15px] font-semibold tabular-nums">{value}</span>
      </span>
    </motion.div>
  )
}

/** Soft glass slabs and rings behind the hero, in the spirit of the reference. Decorative only. */
function HeroArt() {
  const reduce = useReducedMotion()
  const slab = (cls: string, delay: number) => (
    <motion.div
      aria-hidden="true"
      className={`absolute rounded-[34px] border border-white/70 bg-gradient-to-br from-white/80 via-[#cfe0ff]/50 to-[#bfeedd]/50 shadow-[0_30px_60px_-30px_rgba(59,130,246,0.5)] backdrop-blur-md ${cls}`}
      animate={reduce ? undefined : { y: [0, -14, 0] }}
      transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut', delay }}
    />
  )
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <div
        className="absolute inset-0"
        style={{
          background: 'linear-gradient(180deg,#e4f7ee 0%,#e1ebff 38%,#f4f6fb 78%,#f5f6f9 100%)',
        }}
      />
      <div
        className="absolute inset-0 opacity-70"
        style={{
          background: 'repeating-radial-gradient(circle at 50% 62%, transparent 0 110px, rgba(59,130,246,0.09) 111px 112px)',
          maskImage: 'radial-gradient(ellipse at 50% 55%, black 20%, transparent 75%)',
          WebkitMaskImage: 'radial-gradient(ellipse at 50% 55%, black 20%, transparent 75%)',
        }}
      />
      <div className="absolute -left-24 top-40 hidden h-[420px] w-[420px] rounded-full bg-[#3fd6a6]/25 blur-3xl lg:block" />
      <div className="absolute -right-24 top-24 hidden h-[460px] w-[460px] rounded-full bg-[#3b82f6]/25 blur-3xl lg:block" />
      <div className="hidden lg:block">
        {slab('left-[3%] top-[170px] h-[210px] w-[130px] -rotate-[14deg]', 0)}
        {slab('left-[9%] top-[230px] h-[210px] w-[130px] -rotate-[8deg] opacity-80', 0.6)}
        {slab('right-[3%] top-[150px] h-[220px] w-[130px] rotate-[14deg]', 0.3)}
        {slab('right-[9%] top-[215px] h-[220px] w-[130px] rotate-[8deg] opacity-80', 0.9)}
      </div>
    </div>
  )
}

function Hero() {
  const reduce = useReducedMotion()
  const { scrollY } = useScroll()
  const side = useTransform(scrollY, [0, 600], [0, reduce ? 0 : -36])
  const mid = useTransform(scrollY, [0, 600], [0, reduce ? 0 : -12])
  return (
    <section id="top" className="relative overflow-hidden pb-0 pt-32 sm:pt-36">
      <HeroArt />
      <div className={`${wrap} relative z-10 text-center`}>
        <motion.span
          className="inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/80 px-3.5 py-1.5 text-[13px] font-medium text-body shadow-tile backdrop-blur"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: EASE }}
        >
          <span className="h-2 w-2 rounded-full bg-good" />
          Live on Arc Testnet
        </motion.span>
        <h1 className="mx-auto mt-6 max-w-[860px] text-[44px] font-semibold leading-[1.03] tracking-[-0.035em] sm:text-[64px] lg:text-[78px]">
          <motion.span className="block" initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.65, delay: 0.1, ease: EASE }}>
            Talk by the second.
          </motion.span>
          <motion.span className={`block ${gradientText}`} initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.65, delay: 0.22, ease: EASE }}>
            Pay by the second.
          </motion.span>
        </h1>
        <motion.p
          className="mx-auto mt-6 max-w-[560px] text-lg leading-relaxed text-body"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.36, ease: EASE }}
        >
          Voice calls billed per second in USDC. Your budget waits in escrow, you sign one small payment at a time, and whatever you don’t use comes back to you.
        </motion.p>
        <motion.div
          className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.48, ease: EASE }}
        >
          <StoreButton label="iPhone" href={LINKS.ios} />
          <StoreButton label="Android" href={LINKS.android} />
        </motion.div>
        <motion.p className="mt-4 text-sm text-mute" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 }}>
          Or{' '}
          <a href={LINKS.app} {...appLinkProps} className="font-semibold text-brand underline-offset-4 hover:underline">
            try it on the web
          </a>{' '}
          today. Testnet only, no real funds.
        </motion.p>
      </div>

      <div className="relative z-10 mx-auto mt-14 flex h-[430px] max-w-[1000px] items-start justify-center gap-0 overflow-hidden px-2 sm:h-[520px] lg:h-[560px]">
        <Chip icon={<Timer size={20} />} title="Rate" value="0.0042 USDC / sec" className="left-[2%] top-[40px] lg:left-[1%]" />
        <Chip icon={<Lock size={20} />} title="Locked in escrow" value="10.00 USDC" className="right-[2%] top-[70px] lg:right-[1%]" delay={0.4} />
        <Chip icon={<Zap size={20} />} title="Signed every" value="5 seconds" className="left-[6%] top-[300px] lg:left-[5%]" delay={0.8} />
        <Chip icon={<RotateCcw size={20} />} title="Unused budget" value="Refunded" className="right-[6%] top-[330px] lg:right-[5%]" delay={1.2} />

        <motion.div
          className="hidden -mr-16 mt-14 sm:block lg:-mr-10"
          style={{ y: side }}
          initial={{ opacity: 0, x: 40, rotate: 0 }}
          animate={{ opacity: 1, x: 0, rotate: -6 }}
          transition={{ duration: 0.8, delay: 0.5, ease: EASE }}
        >
          <PhoneFrame scale={0.6}>
            <HomeScreen />
          </PhoneFrame>
        </motion.div>
        <motion.div className="relative z-10" style={{ y: mid }} initial={{ opacity: 0, y: 60 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.35, ease: EASE }}>
          <PhoneFrame scale={0.7} className="sm:scale-100">
            <CallScreen />
          </PhoneFrame>
        </motion.div>
        <motion.div
          className="hidden -ml-16 mt-14 sm:block lg:-ml-10"
          style={{ y: side }}
          initial={{ opacity: 0, x: -40, rotate: 0 }}
          animate={{ opacity: 1, x: 0, rotate: 6 }}
          transition={{ duration: 0.8, delay: 0.5, ease: EASE }}
        >
          <PhoneFrame scale={0.6}>
            <WalletScreen />
          </PhoneFrame>
        </motion.div>
      </div>
    </section>
  )
}

function BuiltWith() {
  const items = ['Arc', 'USDC', 'Privy', 'WebRTC', 'Circle']
  return (
    <section className="border-y border-hair bg-white/60">
      <div className={`${wrap} flex flex-col items-center gap-5 py-9 sm:flex-row sm:justify-between`}>
        <p className="text-sm font-medium text-mute">Built with</p>
        <ul className="flex flex-wrap items-center justify-center gap-x-10 gap-y-3 text-[22px] font-semibold tracking-[-0.02em] text-[#8a93a3]">
          {items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      </div>
    </section>
  )
}

const FEATURES = [
  { icon: <Timer size={22} />, title: 'Pay by the second', body: 'The rate ticks while you talk. You sign one small payment per 5-second block, never an open-ended approval.' },
  { icon: <ShieldCheck size={22} />, title: 'Escrow, not trust', body: 'Your budget is locked in a smart contract before the phone rings. The part you don’t use returns to you.' },
  { icon: <EyeOff size={22} />, title: 'Private audio', body: 'Turn on relay mode to route your audio through a relay, so the other person never sees your IP address.' },
]

function Features() {
  return (
    <section id="features" className="scroll-mt-24 py-24">
      <div className={`${wrap} grid gap-10 lg:grid-cols-[300px_1fr]`}>
        <InView>
          <Eyebrow>Why Nomino</Eyebrow>
          <h2 className="text-[36px] font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[42px]">
            A fairer way
            <br />
            to talk.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-body">
            No subscriptions and no minutes you never use. You pay for the seconds you actually talk, and you can see it adding up live.
          </p>
          <a href="#how" className="mt-6 inline-flex items-center gap-2 font-semibold text-brand">
            See how a call works <ArrowRight size={16} />
          </a>
        </InView>
        <div className="grid gap-4 sm:grid-cols-3">
          {FEATURES.map((f, i) => (
            <InView key={f.title} delay={i * 0.1}>
              <motion.article
                whileHover={{ y: -6 }}
                transition={{ duration: 0.25 }}
                className="h-full rounded-[22px] border border-white bg-white/80 p-6 shadow-[0_12px_40px_-18px_rgba(30,50,90,0.2)] backdrop-blur"
              >
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brandSoft text-brand">{f.icon}</span>
                <h3 className="mt-5 text-xl font-semibold tracking-[-0.01em]">{f.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-body">{f.body}</p>
              </motion.article>
            </InView>
          ))}
        </div>
      </div>
    </section>
  )
}

const STATS = [
  ['5 s', 'Billing block'],
  ['1–50', 'USDC budget per call'],
  ['2 h', 'Longest call'],
  ['Onchain', 'Settled on Arc'],
]

function Stats() {
  return (
    <section className="border-y border-hair bg-white/70">
      <div className={`${wrap} grid grid-cols-2 gap-y-8 py-12 lg:grid-cols-4`}>
        {STATS.map(([big, small], i) => (
          <InView key={small} delay={i * 0.08} className="px-4 text-center lg:border-l lg:border-hair lg:first:border-l-0">
            <div className="text-[34px] font-semibold tracking-[-0.03em] sm:text-[44px]">{big}</div>
            <div className="mt-1 text-sm text-mute">{small}</div>
          </InView>
        ))}
      </div>
    </section>
  )
}

const STEPS = [
  ['Lock your budget', 'Pick how much you’re willing to spend, from 1 to 50 USDC. It moves into escrow before anyone’s phone rings.'],
  ['Their phone rings', 'They have 30 seconds to answer. If they don’t, nothing is charged and your budget stays yours.'],
  ['You talk, billed live', 'Every 5 seconds you sign a small payment for that block only. You can watch the total grow on screen.'],
  ['They’re paid, the rest comes back', 'When the call ends, they receive what you owe and the unused budget returns to you automatically.'],
]

function How() {
  return (
    <section id="how" className="scroll-mt-24 py-24">
      <div className={wrap}>
        <InView className="mx-auto max-w-[620px] text-center">
          <Eyebrow>How it works</Eyebrow>
          <h2 className="text-[36px] font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[44px]">
            From “hello” to settled <span className={gradientText}>in four steps</span>
          </h2>
        </InView>
        <ol className="mt-14 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([title, body], i) => (
            <InView key={title} delay={i * 0.09}>
              <li className="relative h-full overflow-hidden rounded-[22px] bg-white p-6 shadow-tile">
                <span className="text-[56px] font-bold leading-none tracking-[-0.04em] text-[#e3e9f5]">{i + 1}</span>
                <h3 className="mt-3 text-lg font-semibold leading-snug tracking-[-0.01em]">{title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-body">{body}</p>
                <span className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-mint to-[#3b82f6]" style={{ opacity: 0.35 + i * 0.2 }} />
              </li>
            </InView>
          ))}
        </ol>
      </div>
    </section>
  )
}

const SAFETY = [
  ['Your budget sits in a contract, not with us.', 'It’s locked in the escrow contract for the length of the call.'],
  ['Each signature is capped.', 'A payment authorisation covers one block and nothing more.'],
  ['A stuck call can’t trap your money.', 'If settlement ever stalls, you can reclaim your budget once the grace period ends.'],
  ['Your wallet, your key.', 'Create one in seconds or import your own, and export the key whenever you like.'],
]

function Safety() {
  return (
    <section id="safety" className="relative scroll-mt-24 overflow-hidden py-24" style={{ background: 'linear-gradient(170deg,#e4f7ee 0%,#e1ebff 55%,#f5f6f9 100%)' }}>
      <div className={`${wrap} grid items-center gap-12 lg:grid-cols-[1fr_420px]`}>
        <div>
          <InView>
            <Eyebrow>Safety</Eyebrow>
            <h2 className="text-[36px] font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[44px]">
              Your money
              <br />
              <span className={gradientText}>stays yours.</span>
            </h2>
          </InView>
          <ul className="mt-9 flex flex-col gap-5">
            {SAFETY.map(([title, body], i) => (
              <InView key={title} delay={i * 0.08}>
                <li className="flex gap-4">
                  <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-goodSoft text-good">
                    <Check size={16} strokeWidth={2.5} />
                  </span>
                  <p className="text-base leading-relaxed text-body">
                    <b className="font-semibold text-ink">{title}</b> {body}
                  </p>
                </li>
              </InView>
            ))}
          </ul>
        </div>
        <InView className="relative mx-auto">
          <div className="absolute -inset-10 rounded-full bg-[#3b82f6]/20 blur-3xl" aria-hidden="true" />
          <div className="relative">
            <PhoneFrame scale={0.72}>
              <CallsScreen />
            </PhoneFrame>
          </div>
        </InView>
      </div>
    </section>
  )
}

const FAQ = [
  ['Is this real money?', 'Not yet. Nomino runs on Arc Testnet, so everything uses test USDC and no real funds are involved.'],
  ['Do I need a crypto wallet?', 'No. Sign in with Google or email and we create a wallet for you. If you already have one, you can import it instead.'],
  [
    'What if a call ends part-way through a block?',
    'Calls are billed in 5-second blocks, paid in advance, so a call that ends mid-block pays for the whole block. Your unused budget comes back.',
  ],
  ['What if the other person doesn’t answer?', 'They have 30 seconds to pick up. If they don’t, nothing is charged.'],
  [
    'Can I get my budget back if something goes wrong?',
    'Yes. If a call never settles, you can reclaim your budget from the Calls tab once the grace period after the call’s expiry has passed.',
  ],
]

function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-[20px] bg-white shadow-tile">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left text-[17px] font-semibold"
      >
        {q}
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-chip">{open ? <Minus size={16} /> : <Plus size={16} />}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: EASE }}
            className="overflow-hidden"
          >
            <p className="px-6 pb-5 text-[15px] leading-relaxed text-body">{a}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function Faq() {
  return (
    <section id="faq" className="scroll-mt-24 py-24">
      <div className="mx-auto w-full max-w-[760px] px-5">
        <InView className="text-center">
          <Eyebrow>FAQ</Eyebrow>
          <h2 className="text-[36px] font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[44px]">Good questions</h2>
        </InView>
        <div className="mt-10 flex flex-col gap-3">
          {FAQ.map(([q, a], i) => (
            <InView key={q} delay={i * 0.05}>
              <FaqItem q={q} a={a} />
            </InView>
          ))}
        </div>
      </div>
    </section>
  )
}

function Download() {
  return (
    <section id="download" className="scroll-mt-24 px-5 pb-24">
      <InView className="relative mx-auto max-w-[1040px] overflow-hidden rounded-[36px] px-6 py-16 text-center sm:py-20">
        <div className="absolute inset-0" style={{ background: 'linear-gradient(135deg,#d6f6e6 0%,#d4e4ff 55%,#c9dcff 100%)' }} aria-hidden="true" />
        <div className="absolute -right-10 -top-10 h-56 w-40 rotate-[18deg] rounded-[30px] border border-white/70 bg-white/40 backdrop-blur-md" aria-hidden="true" />
        <div className="absolute -bottom-12 -left-6 h-56 w-40 -rotate-[16deg] rounded-[30px] border border-white/70 bg-white/40 backdrop-blur-md" aria-hidden="true" />
        <div className="relative">
          <Eyebrow>Ready to start?</Eyebrow>
          <h2 className="mx-auto max-w-[620px] text-[36px] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[48px]">
            Make your first call <span className={gradientText}>by the second.</span>
          </h2>
          <p className="mx-auto mt-4 max-w-[480px] text-base leading-relaxed text-body">
            The mobile apps are on the way. Until then the web app does everything, on your phone or your laptop.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <StoreButton label="iPhone" href={LINKS.ios} />
            <StoreButton label="Android" href={LINKS.android} />
          </div>
          <a href={LINKS.app} {...appLinkProps} className="mt-5 inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 text-[15px] font-semibold shadow-tile">
            Open the web app <ArrowRight size={16} />
          </a>
        </div>
      </InView>
    </section>
  )
}

function Footer() {
  return (
    <footer className="border-t border-hair bg-white/60">
      <div className={`${wrap} flex flex-col items-center justify-between gap-4 py-10 text-sm text-mute sm:flex-row`}>
        <Logo size={26} />
        <p>Testnet only. No real funds are used.</p>
        <nav className="flex gap-6" aria-label="Footer">
          <a href="#features" className="hover:text-ink">
            Features
          </a>
          <a href="#faq" className="hover:text-ink">
            FAQ
          </a>
          <a href={LINKS.app} {...appLinkProps} className="hover:text-ink">
            Web app
          </a>
        </nav>
      </div>
    </footer>
  )
}

export function Landing() {
  return (
    <ScrollDirectionProvider>
      <div className="min-h-dvh overflow-x-clip bg-canvas text-ink">
        <Nav />
        <main>
          <Hero />
          <BuiltWith />
          <Features />
          <Stats />
          <How />
          <Safety />
          <Faq />
          <Download />
        </main>
        <Footer />
      </div>
    </ScrollDirectionProvider>
  )
}
