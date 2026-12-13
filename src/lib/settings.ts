import { supabase } from './supabase'
import type { Settings } from './supabase'
import { setTZ } from './format'
import { setStepGoal } from './coach'

const DEFAULTS: Settings = { id: 1, height_in: 67, units: 'lb', tz: 'America/New_York', goal: 'cut', step_goal: 12000, onboarded: true }
let cache: Settings = DEFAULTS

/** The current settings (loaded once at start-up, updated on save). */
export const settings = () => cache

function apply(s: Settings) {
  cache = s
  setTZ(s.tz)
  setStepGoal(s.step_goal)
}

export async function loadSettings(): Promise<Settings> {
  const { data } = await supabase.from('settings').select('*').eq('id', 1)
  const row = (data as Settings[] | null)?.[0]
  apply(row ? { ...DEFAULTS, ...row } : { ...DEFAULTS, onboarded: false })
  return cache
}

export async function saveSettings(patch: Partial<Settings>) {
  const next = { ...cache, ...patch, id: 1 }
  const { error } = await supabase.from('settings').upsert({ ...next, updated_at: new Date().toISOString() })
  if (error) throw new Error(error.message)
  apply(next)
}
