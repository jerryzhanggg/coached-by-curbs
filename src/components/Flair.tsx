import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import orb from '../assets/orb.png'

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
      el.style.opacity = '1'
      el.style.pointerEvents = 'auto'
      raf = requestAnimationFrame(tick)
    }
    const land = () => {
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
        <img src={orb} alt="" draggable={false} className="h-12 w-auto select-none drop-shadow-[0_0_14px_rgb(255_255_255_/_0.35)]" />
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

const LINES = ['COACHED BY CURBS', 'SELF-COACHED', 'EST. 2026', 'TRUST THE WEEKLY AVERAGE', 'PROTEIN FIRST', 'STEPS EVERY DAY', 'NO EGO LIFTING']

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
