import type { LiftSet, LogRow } from './supabase'
import type { Week } from './weeks'
import type { Boost } from '../space/Scene'
import { todayISO } from './format'

type PlanetKey = 'log' | 'progress' | 'lifts' | 'training' | 'meals' | 'targets'

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const daysBetween = (a: string, b: string) => Math.round((new Date(`${b}T12:00:00Z`).getTime() - new Date(`${a}T12:00:00Z`).getTime()) / 864e5)
const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`)
  x.setUTCDate(x.getUTCDate() + n)
  return x.toISOString().slice(0, 10)
}

/** Every time a lift beat its previous best weight, with the date it happened. */
export function prDates(sets: LiftSet[]) {
  const byLift = new Map<number, LiftSet[]>()
  for (const s of sets) if (s.weight_lb !== null) byLift.set(s.lift_id, [...(byLift.get(s.lift_id) ?? []), s])
  const out: string[] = []
  for (const list of byLift.values()) {
    list.sort((a, b) => a.date.localeCompare(b.date))
    let best = -Infinity
    let first = true
    for (const s of list) {
      const w = Number(s.weight_lb)
      if (w > best) {
        if (!first) out.push(s.date)
        best = w
      }
      first = false
    }
  }
  return out
}

/** How the galaxy should look for your data right now. */
export function galaxyState(logs: LogRow[], sets: LiftSet[], weeks: Week[]) {
  const today = todayISO()
  const workouts = [...new Set(sets.map((s) => s.date))].sort()

  // this week so far (Sunday → today)
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay()
  const sunday = addDays(today, -dow)
  const elapsed = dow + 1
  const thisWeek = (d: string) => d >= sunday && d <= today
  const weighIns = logs.filter((l) => thisWeek(l.date) && l.weight_lb !== null).length
  const lifted = workouts.filter(thisWeek).length
  const consistency = clamp(0.5 * (weighIns / elapsed) + 0.5 * Math.min(1, lifted / Math.max(1, elapsed - 1)), 0, 1)

  // logging streak: consecutive days with an entry, ending today or yesterday
  const logged = new Set(logs.filter((l) => l.weight_lb !== null || l.steps !== null).map((l) => l.date))
  let streak = 0
  let d = logged.has(today) ? today : addDays(today, -1)
  while (logged.has(d)) {
    streak++
    d = addDays(d, -1)
  }

  const prs = prDates(sets)
  const recentPR = prs.some((p) => daysBetween(p, today) <= 7)

  const complete = weeks.filter((w) => w.complete && w.avg !== null)
  const latest = complete.at(-1)
  const lost = complete.length >= 2 ? (complete[0].avg as number) - (latest?.avg as number) : 0

  const boosts: Partial<Record<PlanetKey, Boost>> = {
    log: { scale: 1 + Math.min(0.3, streak * 0.02), glow: logged.has(today) ? 0.6 : 0 },
    lifts: { scale: 1 + Math.min(0.35, prs.length * 0.015), glow: Math.min(0.5, prs.length * 0.02), flare: recentPR },
    progress: {
      scale: 1 + clamp(lost * 0.03, 0, 0.3),
      glow: latest?.status === 'On track' ? 1 : latest?.status === 'Slow: watch' ? 0.4 : 0,
    },
    training: { glow: Math.min(1, lifted / 6) },
  }
  return { workouts, boosts, consistency, prs: prs.length, recentPR, streak, lifted }
}
