import type { Food, MealItem, MealTiming, RoutineBlock, Session, SplitDay, Target } from './supabase'

export const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const REST = 'Rest'

/** "06:20" → 380 */
export const hm = (t: string | null | undefined) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(t ?? '')
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}
/** 380 → "6:20 AM" */
export const clockLabel = (min: number) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440
  const h = Math.floor(m / 60)
  return `${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
/** 380 → "06:20" (for time inputs) */
export const hhmm = (min: number) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** Is this weekday a training day in the split? */
export const isTrainingDay = (split: SplitDay[], weekday: string) => {
  const w = split.find((d) => d.day === weekday)?.workout
  return Boolean(w && w.trim().toLowerCase() !== REST.toLowerCase())
}
/** Does any training day use this day type? (Used when previewing a day type that isn't today's.) */
export const dayTypeTrains = (split: SplitDay[], dayType: string) => split.some((d) => d.carb_day === dayType && isTrainingDay(split, d.day))

export type ResolvedBlock = { block: RoutineBlock; min: number | null }
export type Day = { wake: number | null; lift: number | null; bed: number | null; blocks: ResolvedBlock[] }

/** Work out today's routine: which blocks apply, and when each happens (wake- and workout-relative times included). */
export function resolveDay(blocks: RoutineBlock[], weekday: string, training: boolean): Day {
  const active = blocks
    .filter((b) => b.days.includes(weekday) && (b.only_on === 'any' || (b.only_on === 'training') === training))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  const wakeB = active.find((b) => b.kind === 'wake')
  const wake = wakeB ? hm(wakeB.clock) : null
  const at = (b: RoutineBlock, lift: number | null): number | null => {
    if (b.anchor === 'wake') return wake === null ? hm(b.clock) : wake + b.offset_min
    if (b.anchor === 'lift') return lift === null ? hm(b.clock) : lift + b.offset_min
    return hm(b.clock)
  }
  const liftB = active.find((b) => b.kind === 'lift')
  const lift = liftB ? at({ ...liftB, anchor: liftB.anchor === 'lift' ? 'clock' : liftB.anchor }, null) : null
  const sleepB = active.find((b) => b.kind === 'sleep')
  const bed = sleepB ? at(sleepB, lift) : null
  return { wake, lift, bed, blocks: active.map((b) => ({ block: b, min: b === wakeB ? wake : b === liftB ? lift : at(b, lift) })) }
}

/** When a meal happens, given its timing rule and the day's anchors. Null = no fixed time. */
export function mealMinute(t: MealTiming | undefined, day: Day): number | null {
  if (!t) return null
  const base = t.anchor === 'wake' ? day.wake : t.anchor === 'lift' ? day.lift : t.anchor === 'bed' ? day.bed : null
  if (t.anchor !== 'clock' && base !== null) return base + t.offset_min
  return hm(t.clock)
}

/** Plain-English version of a timing rule, e.g. "35 min after waking". */
export function timingLabel(anchor: string, offset: number, clock: string | null) {
  const what = anchor === 'wake' ? 'waking' : anchor === 'lift' ? 'the workout starts' : anchor === 'bed' ? 'bed' : ''
  if (anchor === 'clock' || !what) return clock && hm(clock) !== null ? `at ${clockLabel(hm(clock)!)}` : 'anytime'
  if (offset === 0) return anchor === 'wake' ? 'right after waking' : `when ${what}`
  const n = Math.abs(offset)
  const amt = n >= 60 && n % 30 === 0 ? `${n / 60} h` : `${n} min`
  if (anchor === 'lift') return offset < 0 ? `${amt} before the workout` : `${amt} after the workout starts`
  return offset < 0 ? `${amt} before ${what}` : `${amt} after ${what}`
}

export type Macros = { kcal: number; protein: number; carbs: number; fat: number; missing: string[] }
/** Add up a list of meal items using the food library (macros are per 1 of the item's amount). */
export function macrosOf(items: MealItem[], foods: Food[]): Macros {
  const out: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0, missing: [] }
  for (const it of items) {
    const f = foods.find((x) => x.name.toLowerCase() === it.food.toLowerCase())
    const amt = it.amount === null ? 1 : Number(it.amount)
    if (!f || f.kcal === null) {
      if (!out.missing.includes(it.food)) out.missing.push(it.food)
      continue
    }
    out.kcal += Number(f.kcal) * amt
    out.protein += Number(f.protein_g ?? 0) * amt
    out.carbs += Number(f.carbs_g ?? 0) * amt
    out.fat += Number(f.fat_g ?? 0) * amt
  }
  return out
}

/** Other foods in the same swap group. */
export const swapsFor = (name: string, foods: Food[]) => {
  const f = foods.find((x) => x.name.toLowerCase() === name.toLowerCase())
  if (!f?.swap_group) return []
  return foods.filter((x) => x.swap_group === f.swap_group && x.id !== f.id).map((x) => x.name)
}

/** Day types in the user's chosen order. */
export const orderedTypes = (targets: Target[]) => [...targets].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.day_type.localeCompare(b.day_type))

/** Lifts that belong to a session: the lift's "Days" mentions the session's name or short code (or "every"). */
export function liftsForSession<L extends { days: string | null }>(lifts: L[], s: Session) {
  const keys = [s.name, s.code].filter(Boolean).map((k) => k!.toLowerCase())
  return lifts.filter((l) => {
    const d = (l.days ?? '').toLowerCase()
    return d.includes('every') || keys.some((k) => d.includes(k))
  })
}

/* ---------- templates ---------- */

type BlockSeed = Omit<RoutineBlock, 'id' | 'sort_order'>
const ALL = WEEK
const WEEKDAYS = WEEK.slice(1, 6)
const WEEKEND = ['Saturday', 'Sunday']
const b = (title: string, kind: RoutineBlock['kind'], clock: string, detail: string | null = null, days = ALL, only_on: RoutineBlock['only_on'] = 'any'): BlockSeed => ({
  title,
  kind,
  anchor: 'clock',
  clock,
  offset_min: 0,
  detail,
  days,
  only_on,
})

export const ROUTINE_TEMPLATES: Record<string, (wake: string, gym: string) => BlockSeed[]> = {
  'School day': (wake, gym) => [
    b('Wake · weigh in', 'wake', wake),
    { ...b('Classes', 'routine', '08:00', 'until about 3 PM', WEEKDAYS) },
    b('Workout', 'lift', gym, 'about an hour', ALL, 'training'),
    b('Homework', 'routine', '19:30', null, ['Sunday', ...WEEKDAYS.slice(0, 4)]),
    b('Lights out', 'sleep', '22:30'),
  ],
  '9–5': (wake, gym) => [
    b('Wake · weigh in', 'wake', wake),
    b('Work', 'routine', '09:00', 'until 5 PM', WEEKDAYS),
    b('Workout', 'lift', gym, 'about an hour', ALL, 'training'),
    b('Wind down', 'routine', '21:30', 'screens off'),
    b('Lights out', 'sleep', '22:45'),
  ],
  'Night shift': (wake, gym) => [
    b('Wake · weigh in', 'wake', wake),
    b('Workout', 'lift', gym, 'about an hour', ALL, 'training'),
    b('Shift', 'routine', '22:00', 'until 6 AM', WEEKDAYS),
    b('Sleep', 'sleep', '07:30', 'blackout curtains help'),
  ],
  'Free weekends': (wake, gym) => [
    b('Wake · weigh in', 'wake', wake),
    b('Work / school', 'routine', '09:00', null, WEEKDAYS),
    b('Workout', 'lift', gym, 'about an hour', ALL, 'training'),
    b('Free time', 'routine', '12:00', 'walk, friends, errands', WEEKEND),
    b('Lights out', 'sleep', '23:00'),
  ],
}

/** Split templates: weekday (Sun..Sat) → session name or Rest. */
export const SPLIT_TEMPLATES: Record<string, { sessions: { name: string; code: string }[]; week: string[] }> = {
  'Push / Pull / Legs (6 days)': {
    sessions: [
      { name: 'Push', code: 'Push' },
      { name: 'Pull', code: 'Pull' },
      { name: 'Legs', code: 'Legs' },
    ],
    week: ['Rest', 'Push', 'Pull', 'Legs', 'Push', 'Pull', 'Legs'],
  },
  'Upper / Lower (4 days)': {
    sessions: [
      { name: 'Upper', code: 'Upper' },
      { name: 'Lower', code: 'Lower' },
    ],
    week: ['Rest', 'Upper', 'Lower', 'Rest', 'Upper', 'Lower', 'Rest'],
  },
  'Full body (3 days)': {
    sessions: [{ name: 'Full body', code: 'Full' }],
    week: ['Rest', 'Full body', 'Rest', 'Full body', 'Rest', 'Full body', 'Rest'],
  },
}

/**
 * Starting calorie and macro targets (Mifflin–St Jeor × 1.5 activity).
 * Cuts are kept gentle (10% under 18, 15% otherwise) and never below 1,500 kcal.
 */
export function starterTargets(o: { weightLb: number; heightIn: number; age: number; sex: 'male' | 'female'; goal: 'cut' | 'maintain' | 'bulk' }) {
  const kg = o.weightLb / 2.2046
  const cm = o.heightIn * 2.54
  const bmr = 10 * kg + 6.25 * cm - 5 * o.age + (o.sex === 'male' ? 5 : -161)
  const tdee = bmr * 1.5
  const cutPct = o.age < 18 ? 0.1 : 0.15
  const factor = o.goal === 'cut' ? 1 - cutPct : o.goal === 'bulk' ? 1.08 : 1
  const make = (kcal: number) => {
    kcal = Math.max(1500, Math.round(kcal / 10) * 10)
    const protein = Math.round(o.weightLb * 0.8)
    const fat = Math.round((kcal * 0.27) / 9)
    const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4))
    return { kcal, protein_g: protein, carbs_g: carbs, fat_g: fat }
  }
  return { Training: make(tdee * factor * 1.05), Rest: make(tdee * factor * 0.9), maintenance: Math.round(tdee / 10) * 10 }
}
