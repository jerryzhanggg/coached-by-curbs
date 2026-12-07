import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import orb from '../assets/orb.png'
import { Orb3D } from './Orb3D'
import { orbCatch } from '../lib/sound'

const rand = (min: number, max: number) => min + Math.random() * (max - min)

const CATCH_LINES = ['LOCKED IN', '+1 AURA', 'PR INCOMING', 'NO DAYS OFF', 'DIVINE GAINS', 'ORB SECURED', 'CUT SZN', 'TOO SMOOTH']

type Flight = { ys: number[]; scale: number; duration: number; phase: number }
type Burst = { id: number; x: number; y: number; text: string; count: number }

function makeFlight(): Flight {
  const h = window.innerHeight
  const top = 30
  const low = h * 0.6
  const ys = [rand(top, h * 0.3)]
  for (let i = 0; i < 6; i++) {
    const prev = ys[ys.length - 1]
    // Mostly small wobbles, sometimes a big dip or climb
    const jump = Math.random() < 0.35 ? rand(-h * 0.25, h * 0.3) : rand(-50, 50)
    ys.push(Math.min(low, Math.max(top, prev + jump)))
  }
  return { ys, scale: rand(0.8, 1.2), duration: rand(7000, 12000), phase: rand(0, Math.PI * 2) }
}

/** Smoothly passes through each height in turn (cosine easing between them). */
function heightAt(ys: number[], p: number) {
  const seg = p * (ys.length - 1)
  const i = Math.min(Math.floor(seg), ys.length - 2)
  const t = seg - i
  const s = (1 - Math.cos(t * Math.PI)) / 2
  return ys[i] + (ys[i + 1] - ys[i]) * s
}

/**
 * A chrome orb that streaks across the page every so often on a wobbly, random path.
 * Catch it (click or tap) and it bursts into chrome shards with a hype line.
 */
export function FloatingOrb() {
  const ref = useRef<HTMLButtonElement>(null)
  const [bursts, setBursts] = useState<Burst[]>([])
  const caught = useRef(false)
  const [flying, setFlying] = useState(false)
  const [launched, setLaunched] = useState(false)

  useEffect(() => {
    let raf = 0
    let timer = 0
    let flight: Flight
    let start = 0
    const el = ref.current
    if (!el) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const launch = () => {
      flight = makeFlight()
      start = performance.now()
      caught.current = false
      setFlying(true)
      setLaunched(true)
      el.style.opacity = '1'
      el.style.pointerEvents = 'auto'
      raf = requestAnimationFrame(tick)
    }
    const land = () => {
      setFlying(false)
      el.style.opacity = '0'
      el.style.pointerEvents = 'none'
      timer = window.setTimeout(launch, rand(12000, 28000))
    }
    const tick = (now: number) => {
      const p = (now - start) / flight.duration
      if (p >= 1 || caught.current) {
        land()
        return
      }
      const w = window.innerWidth
      const x = w * 1.05 - (w * 1.05 + 260) * p
      const y = heightAt(flight.ys, p) + Math.sin(p * 18 + flight.phase) * 9
      const tilt = Math.sin(p * 9 + flight.phase) * 6
      el.style.transform = `translate(${x}px, ${y}px) rotate(${tilt}deg) scale(${flight.scale})`
      raf = requestAnimationFrame(tick)
    }

    el.style.opacity = '0'
    if (!reduce) timer = window.setTimeout(launch, 2500)
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(timer)
    }
  }, [])

  function onCatch(e: React.MouseEvent) {
    if (caught.current) return
    caught.current = true
    let count = 1
    try {
      count = Number(localStorage.getItem('orbs-caught') ?? '0') + 1
      localStorage.setItem('orbs-caught', String(count))
    } catch {
      /* private mode */
    }
    if (navigator.vibrate) navigator.vibrate([20, 30, 40])
    orbCatch()
    const burst = { id: Date.now(), x: e.clientX, y: e.clientY, text: CATCH_LINES[Math.floor(Math.random() * CATCH_LINES.length)], count }
    setBursts((b) => [...b, burst])
    setTimeout(() => setBursts((b) => b.filter((x) => x.id !== burst.id)), 2200)
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
      <button
        ref={ref}
        type="button"
        aria-label="Catch the orb"
        onClick={onCatch}
        className="absolute left-0 top-0 cursor-pointer p-3 opacity-0 transition-opacity duration-300"
        style={{ willChange: 'transform' }}
      >
        {launched ? <Orb3D active={flying} /> : <img src={orb} alt="" draggable={false} className="h-12 w-auto select-none" />}
      </button>
      {bursts.map((b) => (
        <BurstFx key={b.id} burst={b} />
      ))}
    </div>
  )
}

function BurstFx({ burst }: { burst: Burst }) {
  const shards = Array.from({ length: 22 }, (_, i) => {
    const angle = (i / 22) * Math.PI * 2 + rand(-0.2, 0.2)
    const dist = rand(70, 170)
    return { dx: Math.cos(angle) * dist, dy: Math.sin(angle) * dist, size: rand(4, 10), delay: rand(0, 80), diamond: i % 3 === 0 }
  })
  return (
    <>
      <div className="orb-flash" style={{ left: burst.x, top: burst.y }} />
      <div className="orb-ring" style={{ left: burst.x, top: burst.y }} />
      {shards.map((s, i) => (
        <span
          key={i}
          className={`orb-shard ${s.diamond ? 'rotate-45' : 'rounded-full'}`}
          style={{ left: burst.x, top: burst.y, width: s.size, height: s.size, animationDelay: `${s.delay}ms`, ['--dx' as string]: `${s.dx}px`, ['--dy' as string]: `${s.dy}px` }}
        />
      ))}
      <div className="orb-text font-display" style={{ left: Math.min(Math.max(burst.x, 120), window.innerWidth - 120), top: Math.max(burst.y - 40, 70) }}>
        <div className="chrome-text text-3xl font-bold tracking-widest">{burst.text}</div>
        <div className="mt-1 text-center text-xs font-semibold tracking-[0.3em] text-dim">ORB #{burst.count}</div>
      </div>
    </>
  )
}

const LINES = ['ACRT', 'COACHED BY CURBS', 'SELF-COACHED', 'EST. 2026', 'TRUST THE WEEKLY AVERAGE', 'PROTEIN FIRST', 'STEPS EVERY DAY', 'NO EGO LIFTING']

/** A thin strip of slowly scrolling text under the header. */
export function Ticker() {
  const row = LINES.join('  ✦  ') + '  ✦  '
  return (
    <div
      aria-hidden
      className="relative cursor-pointer select-none overflow-hidden border-y border-line bg-ink/50 py-1.5"
      onPointerDown={(e) => {
        const strip = e.currentTarget.firstElementChild
        strip?.classList.add('ticker-fast')
        if (navigator.vibrate) navigator.vibrate(10)
        setTimeout(() => strip?.classList.remove('ticker-fast'), 2500)
      }}
    >
      <div className="ticker flex w-max whitespace-nowrap font-display text-[11px] font-semibold tracking-[0.3em] text-dim">
        <span className="px-2">{row}</span>
        <span className="px-2">{row}</span>
      </div>
    </div>
  )
}

/** A heading whose letters rise in one after another, in shimmering chrome. */
export function RevealText({ text, className = '' }: { text: string; className?: string }) {
  return (
    <span className={`inline-block ${className}`} aria-label={text}>
      {text.split('').map((ch, i) => (
        <motion.span
          key={`${ch}-${i}`}
          aria-hidden
          className="chrome-text inline-block"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.04, duration: 0.45, ease: 'easeOut' }}
        >
          {ch === ' ' ? ' ' : ch}
        </motion.span>
      ))}
    </span>
  )
}

/** Fire a save celebration from anywhere: chrome shards burst up and a toast slides in. */
export function celebrate(text = 'Saved', big = false) {
  window.dispatchEvent(new CustomEvent('curbs:celebrate', { detail: { text, big } }))
}

type Toast = { id: number; text: string; big: boolean }

export function Celebrations() {
  const [toasts, setToasts] = useState<Toast[]>([])
  useEffect(() => {
    const on = (e: Event) => {
      const { text, big } = (e as CustomEvent<{ text: string; big: boolean }>).detail
      const t = { id: Date.now() + Math.random(), text, big }
      setToasts((list) => [...list.slice(-2), t])
      setTimeout(() => setToasts((list) => list.filter((x) => x.id !== t.id)), big ? 2600 : 1800)
    }
    window.addEventListener('curbs:celebrate', on)
    return () => window.removeEventListener('curbs:celebrate', on)
  }, [])
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tabbar-h)+16px)] z-[70] flex flex-col items-center gap-2 lg:bottom-10 lg:left-64">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            className="relative"
            initial={{ y: 24, opacity: 0, scale: 0.8 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -14, opacity: 0, scale: 0.92 }}
            transition={{ type: 'spring', damping: 16, stiffness: 320 }}
          >
            {Array.from({ length: t.big ? 22 : 12 }, (_, i) => {
              const a = (i / (t.big ? 22 : 12)) * Math.PI * 2 + Math.random() * 0.4
              const d = (t.big ? 110 : 70) + Math.random() * 40
              return (
                <motion.span
                  key={i}
                  className={`absolute left-1/2 top-1/2 h-2 w-1 rounded-sm ${i % 4 === 0 ? 'bg-mint' : 'bg-gradient-to-b from-white to-zinc-400'}`}
                  initial={{ x: 0, y: 0, opacity: 1, rotate: 0 }}
                  animate={{ x: Math.cos(a) * d, y: Math.sin(a) * d - 20, opacity: 0, rotate: 360 * (Math.random() > 0.5 ? 1 : -1) }}
                  transition={{ duration: 0.9, ease: 'easeOut' }}
                />
              )
            })}
            <div className="chrome-fill glow-btn flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold text-chrome-ink shadow-[0_10px_40px_-10px_rgb(255_255_255_/_0.6)]">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-ink text-[11px] text-mint">✓</span>
              {t.text}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
