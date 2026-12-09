import type { LogRow } from './supabase'

export const MIN_WEIGH_INS = 4

export type Status = 'Baseline' | 'On track' | 'Slow: watch' | 'Stalled 2 wks: adjust' | 'Too fast' | 'Gaining' | 'In progress' | 'Diet break' | 'Post-break'

export type Week = {
  label: string
  start: string
  weighIns: number
  complete: boolean
  avg: number | null
  change: number | null
  changePct: number | null
  status: Status
  waist: number | null
  steps: number | null
  sleep: number | null
}

/** Sunday that starts the week holding this date, as YYYY-MM-DD. */
export function weekStart(date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - d.getUTCDay())
  return d.toISOString().slice(0, 10)
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
const nums = (xs: (number | null)[]) => xs.filter((v): v is number => v !== null)

/**
 * Same rules as the original coaching Sheet: a week counts once it has 4+ weigh-ins, and its
 * status comes from the % change of the weekly average versus the last complete week.
 */
/** `breaks` = week starts marked as diet breaks; that week and the one after aren't judged. */
export function buildWeeks(rows: LogRow[], breaks: string[] = []): Week[] {
  const groups = new Map<string, LogRow[]>()
  for (const r of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    const key = weekStart(r.date)
    groups.set(key, [...(groups.get(key) ?? []), r])
  }
  const weeks: Week[] = []
  let prev: Week | null = null
  ;[...groups.keys()].sort().forEach((start, i) => {
    const list = groups.get(start) ?? []
    const weights = nums(list.map((r) => (r.weight_lb === null ? null : Number(r.weight_lb))))
    const complete = weights.length >= MIN_WEIGH_INS
    const avg = mean(weights)
    const waists = nums(list.map((r) => (r.waist_in === null ? null : Number(r.waist_in))))
    let change: number | null = null
    let changePct: number | null = null
    let status: Status
    if (!complete) status = 'In progress'
    else if (!prev || prev.avg === null) status = 'Baseline'
    else {
      change = (avg as number) - prev.avg
      changePct = change / prev.avg
      if (changePct > 0) status = 'Gaining'
      else if (changePct <= -0.01) status = 'Too fast'
      else if (changePct <= -0.005) status = 'On track'
      else if (prev.changePct !== null && prev.changePct > -0.005) status = 'Stalled 2 wks: adjust'
      else status = 'Slow: watch'
    }
    const week: Week = {
      label: `Wk ${i + 1}`,
      start,
      weighIns: weights.length,
      complete,
      avg,
      change,
      changePct,
      status,
      waist: waists.length ? waists[waists.length - 1] : null,
      steps: mean(nums(list.map((r) => r.steps))),
      sleep: mean(nums(list.map((r) => (r.sleep_h === null ? null : Number(r.sleep_h))))),
    }
    if (complete && breaks.includes(start)) week.status = 'Diet break'
    else if (complete && prev && breaks.includes(prev.start)) week.status = 'Post-break'
    weeks.push(week)
    if (complete) prev = week
  })
  return weeks
}

export type Tone = 'good' | 'warn' | 'bad' | 'quiet'

export function toneOf(status: Status): Tone {
  if (status === 'On track') return 'good'
  if (status === 'Slow: watch' || status === 'Too fast') return 'warn'
  if (status === 'Stalled 2 wks: adjust' || status === 'Gaining') return 'bad'
  return 'quiet'
}

