import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { orbCatch } from '../lib/sound'

const rand = (min: number, max: number) => min + Math.random() * (max - min)

const CATCH_LINES = ['LOCKED IN', '+1 AURA', 'PR INCOMING', 'NO DAYS OFF', 'DIVINE GAINS', 'STAR CAUGHT', 'CUT SZN', 'TOO SMOOTH']

type Burst = { id: number; x: number; y: number; text: string; count: number }

/** One shooting-star pass: a straight dive across the sky that speeds up, then burns out. */
type Pass = { x0: number; y0: number; dx: number; dy: number; len: number; dur: number; start: number }
type Spark = { x: number; y: number; vx: number; vy: number; born: number; life: number; size: number }

function makePass(w: number, h: number, now: number): Pass {
  const ang = rand(0.14, 0.4) // heading left and a little down
  return { x0: rand(w * 0.7, w * 1.05), y0: rand(h * 0.03, h * 0.32), dx: -Math.cos(ang), dy: Math.sin(ang), len: Math.hypot(w, h) * rand(0.75, 0.95), dur: rand(2500, 3500), start: now }
}

/**
 * The shooting star. It flies through the space background (behind the content), drawn on a
 * 2D canvas with the same white-mint light as the app's stars. Tap empty space where it is to catch it.
 */
export function FloatingOrb() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [bursts, setBursts] = useState<Burst[]>([])
  const head = useRef<{ x: number; y: number; on: boolean }>({ x: 0, y: 0, on: false })
  const catchAt = useRef<((x: number, y: number) => void) | null>(null)

  useEffect(() => {
    const c = canvas.current
    if (!c) return
    const ctx = c.getContext('2d')
    if (!ctx) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let w = 0
    let h = 0
    let dpr = 1
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = window.innerWidth
      h = window.innerHeight
      c.width = w * dpr
      c.height = h * dpr
      c.style.width = `${w}px`
      c.style.height = `${h}px`
    }
    resize()
    window.addEventListener('resize', resize)

    let pass: Pass | null = null
    let nextAt = performance.now() + 3500
    let sparks: Spark[] = []
    let lastSpark = 0
    let raf = 0

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      if (!pass && now >= nextAt && document.visibilityState === 'visible') pass = makePass(w, h, now)
      if (!pass && !sparks.length) return
      ctx.globalCompositeOperation = 'lighter'

      if (pass) {
        const p = Math.min(1, (now - pass.start) / pass.dur)
        const e = Math.pow(p, 1.55) // speeds up as it falls
        const speed = 1.55 * Math.pow(Math.max(p, 0.02), 0.55)
        const hx = pass.x0 + pass.dx * pass.len * e
        const hy = pass.y0 + pass.dy * pass.len * e
        const fade = Math.min(1, p / 0.12) * Math.min(1, (1 - p) / 0.2)
        head.current = { x: hx, y: hy, on: fade > 0.25 }
        const tailLen = (70 + 260 * speed) * (0.4 + 0.6 * fade)
        const tx = hx - pass.dx * tailLen
        const ty = hy - pass.dy * tailLen
        const nx = -pass.dy
        const ny = pass.dx
        const hw = 2.6

        // tapered tail: white at the head, mint fading out at the far end
        const g = ctx.createLinearGradient(hx, hy, tx, ty)
        g.addColorStop(0, `rgba(255,255,255,${0.9 * fade})`)
        g.addColorStop(0.25, `rgba(205,250,232,${0.55 * fade})`)
        g.addColorStop(1, 'rgba(159,245,208,0)')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.moveTo(hx + nx * hw, hy + ny * hw)
        ctx.lineTo(tx, ty)
        ctx.lineTo(hx - nx * hw, hy - ny * hw)
        ctx.closePath()
        ctx.fill()
        // soft outer glow along the tail
        const g2 = ctx.createLinearGradient(hx, hy, tx, ty)
        g2.addColorStop(0, `rgba(159,245,208,${0.22 * fade})`)
        g2.addColorStop(1, 'rgba(159,245,208,0)')
        ctx.fillStyle = g2
        ctx.beginPath()
        ctx.moveTo(hx + nx * 9, hy + ny * 9)
        ctx.lineTo(hx - pass.dx * tailLen * 0.7, hy - pass.dy * tailLen * 0.7)
        ctx.lineTo(hx - nx * 9, hy - ny * 9)
        ctx.closePath()
        ctx.fill()
        // the head
        const r = 16 + 6 * speed
        const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, r)
        hg.addColorStop(0, `rgba(255,255,255,${fade})`)
        hg.addColorStop(0.18, `rgba(235,255,248,${0.85 * fade})`)
        hg.addColorStop(0.45, `rgba(159,245,208,${0.28 * fade})`)
        hg.addColorStop(1, 'rgba(159,245,208,0)')
        ctx.fillStyle = hg
        ctx.beginPath()
        ctx.arc(hx, hy, r, 0, Math.PI * 2)
        ctx.fill()

        // sparks peel off the head
        if (now - lastSpark > 90 && fade > 0.3) {
          lastSpark = now
          sparks.push({ x: hx, y: hy, vx: -pass.dx * rand(20, 70) + nx * rand(-25, 25), vy: -pass.dy * rand(20, 70) + ny * rand(-25, 25), born: now, life: rand(600, 900), size: rand(0.8, 1.6) })
        }
        if (p >= 1) {
          pass = null
          head.current.on = false
          nextAt = now + rand(15000, 30000)
        }
      }

      sparks = sparks.filter((sp) => now - sp.born < sp.life)
      for (const sp of sparks) {
        const a = (now - sp.born) / 1000
        const o = 1 - (now - sp.born) / sp.life
        ctx.fillStyle = `rgba(215,255,238,${o})`
        ctx.beginPath()
        ctx.arc(sp.x + sp.vx * a, sp.y + sp.vy * a + 40 * a * a, sp.size, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalCompositeOperation = 'source-over'
    }
    raf = requestAnimationFrame(frame)

    // caught: burst into sparks and end this pass
    catchAt.current = (x, y) => {
      for (let i = 0; i < 46; i++) {
        const a = rand(0, Math.PI * 2)
        const v = rand(60, 260)
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, born: performance.now(), life: rand(500, 1100), size: rand(1, 2.4) })
      }
      pass = null
      head.current.on = false
      nextAt = performance.now() + rand(15000, 30000)
    }
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
    }
  }, [])

  // tap empty space where the star is (buttons and fields keep working as normal)
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const hd = head.current
      if (!hd.on) return
      const target = e.target as Element | null
      if (target?.closest?.('button, a, input, select, textarea, label, [role="button"]')) return
      if (Math.hypot(e.clientX - hd.x, e.clientY - hd.y) > 56) return
      catchAt.current?.(hd.x, hd.y)
      let count = 1
      try {
        count = Number(localStorage.getItem('orbs-caught') ?? '0') + 1
        localStorage.setItem('orbs-caught', String(count))
      } catch {
        /* private mode */
      }
      if (navigator.vibrate) navigator.vibrate([20, 30, 40])
      orbCatch()
      const burst = { id: Date.now(), x: hd.x, y: hd.y, text: CATCH_LINES[Math.floor(Math.random() * CATCH_LINES.length)], count }
      setBursts((b) => [...b, burst])
      setTimeout(() => setBursts((b) => b.filter((x) => x.id !== burst.id)), 2200)
    }
    document.addEventListener('pointerdown', onDown, { capture: true })
    return () => document.removeEventListener('pointerdown', onDown, { capture: true })
  }, [])

  return (
    <>
      <canvas ref={canvas} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[5]" />
      <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
        {bursts.map((b) => (
          <BurstFx key={b.id} burst={b} />
        ))}
      </div>
    </>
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
