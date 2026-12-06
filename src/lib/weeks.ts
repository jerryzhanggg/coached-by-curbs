import type { LogRow } from './supabase'

export const MIN_WEIGH_INS = 4

export type Status = 'Baseline' | 'On track' | 'Slow: watch' | 'Stalled 2 wks: adjust' | 'Too fast' | 'Gaining' | 'In progress'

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
export function buildWeeks(rows: LogRow[]): Week[] {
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

/** The self-coaching note for a week: what the status means and what to do about it. */
export function coachNote(week: Week | null, current: Week | null): { title: string; body: string } {
  const missing =
    current && !current.complete
      ? ` This week has ${current.weighIns} of ${MIN_WEIGH_INS} weigh-ins so far, so keep stepping on the scale.`
      : ''
  if (!week) return { title: 'Building your baseline', body: `Log at least ${MIN_WEIGH_INS} weigh-ins this week to get your first average.${missing}` }
  switch (week.status) {
    case 'On track':
      return { title: 'Right on pace', body: `Losing 0.5–1% a week is the sweet spot for keeping muscle. Change nothing.${missing}` }
    case 'Slow: watch':
      return { title: 'A bit slow — hold steady', body: `One slow week is often just water. Keep the plan and watch next week before changing anything.${missing}` }
    case 'Stalled 2 wks: adjust':
      return {
        title: 'Two slow weeks — time to adjust',
        body: `Start with movement: add about 2,000 steps a day. If it is still stalled next week, trim a little from rest-day carbs rather than cutting protein.${missing}`,
      }
    case 'Too fast':
      return {
        title: 'Dropping too fast',
        body: `Losing over 1% a week risks muscle and energy. Add some food back, ideally carbs around training.${missing}`,
      }
    case 'Gaining':
      return { title: 'Average went up', body: `Check sodium, sleep and whether meals drifted from the plan. One week up is not a trend — log carefully this week.${missing}` }
    case 'Baseline':
      return { title: 'Baseline set', body: `Next full week is the first comparison.${missing}` }
    default:
      return { title: 'Week in progress', body: missing.trim() }
  }
}
