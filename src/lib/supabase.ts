import { createClient } from '@supabase/supabase-js'

// Both values are safe to ship in the browser: every table is locked by row-level security
// to the owner's email, so the key alone reads nothing.
const SUPABASE_URL = 'https://jurmoxfesvbkdqqxjkne.supabase.co'
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_tWCrhkh9-3fCstbbJc2mmw_tGjf1bJJ'

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
})

/** A user-defined day type, e.g. High / Medium / Rest or Training / Rest. */
export type DayType = string

export type LogRow = {
  id: number
  date: string
  weight_lb: number | null
  steps: number | null
  sleep_h: number | null
  kcal_in?: number | null
  protein_in?: number | null
  carbs_in?: number | null
  fat_in?: number | null
  intake_synced_at?: string | null
  cardio_pre_min?: number | null
  cardio_post_min?: number | null
  bed_time: string | null
  wake_time: string | null
  waist_in: number | null
  photos_taken: boolean
  note: string | null
}

export type Lift = {
  id: number
  exercise: string
  form_cue: string | null
  days: string | null
  weight_lb: number | null
  reps: number | null
  target_sets: number | null
  target_reps: string | null
  video_url: string | null
  sort_order: number | null
}

export type LiftSet = { id: number; lift_id: number; date: string; weight_lb: number | null; reps: number | null }

export type SplitDay = { id: number; day: string; workout: string | null; carb_day: DayType | null; sort_order: number | null }

export type MealItem = {
  id: number
  day_type: DayType
  meal: string | null
  food: string
  amount: number | null
  sort_order: number | null
}

export type Target = { sort_order?: number | null; day_type: DayType; kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null }

/** Throws the Supabase error so callers can show it, otherwise returns the rows. */
export function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

export type RoutineBlock = {
  id: number
  title: string
  detail: string | null
  kind: 'wake' | 'routine' | 'lift' | 'sleep'
  anchor: 'clock' | 'wake' | 'lift'
  clock: string | null
  offset_min: number
  days: string[]
  only_on: 'any' | 'training' | 'rest'
  sort_order: number | null
}
export type MealTiming = { id: number; day_type: string; meal: string; anchor: 'clock' | 'wake' | 'lift' | 'bed'; offset_min: number; clock: string | null }
export type Food = { id: number; name: string; unit: string | null; kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null; swap_group: string | null }
export type Session = { id: number; name: string; code: string | null; sort_order: number | null }
export type Settings = { id: number; height_in: number | null; units: 'lb' | 'kg'; tz: string; goal: 'cut' | 'maintain' | 'bulk'; step_goal: number | null; onboarded: boolean }
