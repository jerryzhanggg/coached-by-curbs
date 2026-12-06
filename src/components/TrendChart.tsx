import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'

/** True on a laptop-sized screen, so charts draw wider instead of scaling up. */
function useWide() {
  const q = '(min-width: 1024px)'
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches)
  useEffect(() => {
    const m = window.matchMedia(q)
    const on = () => setWide(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return wide
}

type Point = { x: string; y: number }

/** Daily weigh-ins as faint dots, weekly averages as a glowing line that draws itself in. */
export function TrendChart({ daily, weekly, height = 180, narrow = false }: { daily: Point[]; weekly: Point[]; height?: number; narrow?: boolean }) {
  const wide = useWide() && !narrow
  const W = wide ? 900 : 340
  const H = wide ? Math.round(height * 1.2) : height
  const pad = { l: 30, r: 8, t: 10, b: 20 }
  const all = [...daily, ...weekly]
  if (all.length < 2) return <p className="py-6 text-center text-sm text-dim">Log a few weigh-ins to see your trend.</p>
  const xs = [...new Set(all.map((p) => p.x))].sort()
  const min = Math.floor(Math.min(...all.map((p) => p.y)) - 1)
  const max = Math.ceil(Math.max(...all.map((p) => p.y)) + 1)
  const t0 = new Date(xs[0]).getTime()
  const t1 = new Date(xs[xs.length - 1]).getTime() || t0 + 1
  const X = (d: string) => pad.l + ((new Date(d).getTime() - t0) / Math.max(t1 - t0, 1)) * (W - pad.l - pad.r)
  const Y = (v: number) => pad.t + (1 - (v - min) / Math.max(max - min, 1)) * (H - pad.t - pad.b)
  const line = weekly.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(' ')
  const ticks = [min, Math.round((min + max) / 2), max]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Weight trend">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={Y(t)} y2={Y(t)} stroke="rgb(255 255 255 / 0.06)" />
          <text x={pad.l - 6} y={Y(t) + 4} textAnchor="end" fontSize="10" fill="#93a39b">
            {t}
          </text>
        </g>
      ))}
      {daily.map((p, i) => (
        <motion.circle key={p.x} cx={X(p.x)} cy={Y(p.y)} r={2.2} fill="#93a39b" initial={{ opacity: 0 }} animate={{ opacity: 0.55 }} transition={{ delay: i * 0.01 }} />
      ))}
      {weekly.length > 1 && (
        <>
          <motion.path d={line} fill="none" stroke="#3ddc97" strokeWidth={8} strokeOpacity={0.18} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.4, ease: 'easeInOut' }} />
          <motion.path d={line} fill="none" stroke="#3ddc97" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.4, ease: 'easeInOut' }} />
        </>
      )}
      {weekly.map((p, i) => (
        <motion.circle key={`w${p.x}`} cx={X(p.x)} cy={Y(p.y)} r={3.5} fill="#3ddc97" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.3 + i * 0.15 }} />
      ))}
    </svg>
  )
}

/** A tiny line for a lift's history. */
export function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null
  const W = 80
  const H = 24
  const min = Math.min(...values)
  const max = Math.max(...values)
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * W).toFixed(1)},${(H - 2 - ((v - min) / Math.max(max - min, 1)) * (H - 4)).toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-6 w-20" aria-hidden>
      <polyline points={pts} fill="none" stroke="#3ddc97" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
