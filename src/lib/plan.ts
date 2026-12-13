import type { Food, MealItem, Session, Target } from './supabase'

export const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const REST = 'Rest'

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
