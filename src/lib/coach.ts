import type { DayType, Target } from './supabase'
import type { Week } from './weeks'
import { MIN_WEIGH_INS } from './weeks'

/** Cut targets: lose 0.5–1% of body weight per week. */
export const CUT = { fast: -0.01, good: -0.005, slow: -0.0025 }
/** From the plan sheet: 12,000 steps a day, every day. */
export let STEP_GOAL = 12000
export function setStepGoal(n: number | null | undefined) {
  if (n && n > 0) STEP_GOAL = n
}

export type CoachChange = { day_type: DayType; carbs_before: number; carbs_after: number; kcal_before: number; kcal_after: number }
export type CoachChangeRow = { id: number; created_at: string; summary: string; changes: CoachChange[]; undone: boolean }

export type Advice = {
  title: string
  body: string
  tone: 'good' | 'warn' | 'bad' | 'quiet'
  /** a concrete target change you can apply with one tap */
  action?: { label: string; summary: string; deltas: { day_type: DayType; carbs: number }[] }
  /** the most recent applied change, shown with an Undo while it settles */
  recent?: CoachChangeRow
  /** set when last week is marked as a diet break (so it can be unmarked) */
  breakWeek?: string
}

const pct = (v: number) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(2)}%`
const lb = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)} lb`

/**
 * The smart coach for a cut. Reads your weekly-average trend against a 0.5–1%/week loss,
 * checks steps and sleep before touching food, and suggests a specific carb change.
 */
export function smartCoach(weeks: Week[], targets: Target[], history: CoachChangeRow[], breaks: string[] = []): Advice {
  const complete = weeks.filter((w) => w.complete && w.avg !== null)
  const current = weeks.at(-1)?.complete === false ? weeks.at(-1)! : null
  const missing = current ? ` This week has ${current.weighIns} of ${MIN_WEIGH_INS} weigh-ins so far.` : ''
  const recent = history.find((h) => !h.undone)
  const daysSince = recent ? (Date.now() - new Date(recent.created_at).getTime()) / 864e5 : Infinity

  const rated = complete.filter((w) => w.changePct !== null)
  if (rated.length < 1) {
    return { title: 'Building your trend', body: `The coach needs two full weeks (${MIN_WEIGH_INS}+ weigh-ins each) to read your rate of loss.${missing}`, tone: 'quiet' }
  }

  const last = rated.at(-1)!
  const isBreak = (w?: Week) => !!w && breaks.includes(w.start)
  const afterBreak = isBreak(complete.at(-2))
  // ignore break weeks when looking back for a second slow week
  const prev = rated.slice(0, -1).filter((w) => !isBreak(w)).at(-1)
  const r = last.changePct as number
  const steps = last.steps
  const sleep = last.sleep
  const trend = `Weekly average ${(last.avg as number).toFixed(1)} lb (${lb(last.change as number)}, ${pct(r)}). Your cut target is −0.5% to −1% a week.`

  // diet breaks: no changes during one, and the week after is mostly water coming back
  if (isBreak(last)) {
    return { title: 'Diet break week', body: `Last week was a planned diet break, so the scale isn't judged. Back to the plan, and the coach will read the trend again in two weeks.${missing}`, tone: 'quiet', breakWeek: last.start }
  }
  if (afterBreak) {
    return {
      title: 'Post-break water: judge next week',
      body: `Weekly average ${(last.avg as number).toFixed(1)} lb (${lb(last.change as number)}). The week after a diet break usually holds extra water and glycogen, so this isn't real fat gain. Keep the plan exactly as is and judge next week.${missing}`,
      tone: 'quiet',
    }
  }

  // give an applied change a week before judging it
  if (recent && daysSince < 7) {
    const when = new Date(recent.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    return { title: 'Change in progress', body: `On ${when} you applied: ${recent.summary}. Give it a full week of weigh-ins before judging it.${missing}`, tone: 'quiet', recent }
  }

  const carbs = (d: DayType) => Number(targets.find((t) => t.day_type === d)?.carbs_g ?? 0)
  const stepsLow = steps !== null && steps < STEP_GOAL * 0.95
  const earlier = rated.slice(0, -1).map((w) => w.steps).filter((v): v is number => v !== null)
  const earlierSteps = earlier.length ? Math.max(...earlier) : null
  const sleepLow = sleep !== null && sleep < 6.5
  const sleepNote = sleepLow ? ` Sleep averaged ${sleep!.toFixed(1)} h, and short sleep holds water and raises hunger, so aim for 7+.` : ''

  if (r < CUT.fast) {
    return {
      title: 'Dropping too fast',
      body: `${trend} Losing over 1% a week risks muscle. Add back about 25 g of carbs (half a bagel) on Medium and High days, around training.${missing}`,
      tone: 'warn',
      action: { label: 'Add 25 g carbs on Medium + High', summary: '+25 g carbs on Medium and High days', deltas: [{ day_type: 'Medium', carbs: 25 }, { day_type: 'High', carbs: 25 }] },
    }
  }
  if (r <= CUT.good) {
    return { title: 'Right on pace', body: `${trend} Change nothing: this is the sweet spot for keeping muscle.${sleepNote}${missing}`, tone: 'good' }
  }

  const prevSlow = prev?.changePct != null && (prev.changePct as number) > CUT.good
  const stalled = r > CUT.slow
  if (!stalled && !prevSlow) {
    return { title: 'A bit slow: hold steady', body: `${trend} One slow week is often water. Keep the plan and check again next week.${sleepNote}${missing}`, tone: 'warn' }
  }

  // two slow weeks, or flat/gaining
  if (stepsLow) {
    return {
      title: 'Steps first',
      body: `${trend} Before cutting food: steps averaged ${Math.round(steps! / 100) / 10}k against your ${STEP_GOAL / 1000}k goal${earlierSteps && earlierSteps > steps! + 2000 ? `, down from ${Math.round(earlierSteps / 100) / 10}k when you were losing well` : ''}. Hit ${STEP_GOAL / 1000}k every day this week, then reassess. The food plan stays the same for now.${sleepNote}${missing}`,
      tone: 'warn',
    }
  }
  const gaining = r > 0.0025
  const has = (d: DayType) => targets.some((t) => t.day_type === d)
  // your everyday training type (Medium if you have it, otherwise the type with the most carbs)
  const main = has('Medium') ? 'Medium' : ([...targets].sort((a, b) => Number(b.carbs_g ?? 0) - Number(a.carbs_g ?? 0))[0]?.day_type ?? 'Medium')
  const deltas: { day_type: DayType; carbs: number }[] = [{ day_type: main, carbs: -25 }]
  if (gaining && has('High') && main !== 'High' && carbs('High') > 100) deltas.push({ day_type: 'High', carbs: -25 })
  const label = gaining ? 'Cut 25 g carbs on Medium + High' : 'Cut 25 g carbs on Medium days'
  return {
    title: gaining ? 'Weight is going up: time to adjust' : 'Two slow weeks: time to adjust',
    body: `${trend} Steps are on target, so trim food: ${gaining ? '25 g of carbs (about half a bagel) on Medium and High days' : '25 g of carbs (about half a bagel) on Medium days'}. That's roughly ${gaining ? '600' : '500'} kcal less per week. Protein stays the same.${sleepNote}${missing}`,
    tone: 'bad',
    action: { label, summary: gaining ? '−25 g carbs on Medium and High days' : '−25 g carbs on Medium days', deltas },
  }
}
