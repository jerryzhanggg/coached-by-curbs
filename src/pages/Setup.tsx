import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { must, supabase } from '../lib/supabase'
import type { Session, SplitDay } from '../lib/supabase'
import { fmtInt } from '../lib/format'
import { REST, ROUTINE_TEMPLATES, SPLIT_TEMPLATES, WEEK, starterTargets } from '../lib/plan'
import { saveSettings, settings } from '../lib/settings'
import { FieldInput, GlowButton, PageTitle } from '../components/ui'
import type { Field, Values } from '../components/ui'
import { celebrate } from '../components/Flair'

const ZONES = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu', 'Europe/London', 'Europe/Paris', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Sydney']
const GOALS: [string, 'cut' | 'maintain' | 'bulk'][] = [
  ['Lose fat (cut)', 'cut'],
  ['Maintain', 'maintain'],
  ['Build muscle (lean bulk)', 'bulk'],
]

/** First-run setup, and a place to re-apply templates later. Nothing is replaced unless its box is ticked. */
export default function Setup() {
  const navigate = useNavigate()
  const s = settings()
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone
  const [v, setV] = useState<Values>({
    tz: s.tz || here,
    height: String(s.height_in ?? ''),
    height_unit: 'in',
    weight: '',
    age: '',
    sex: 'Male',
    goal: GOALS.find((g) => g[1] === s.goal)?.[0] ?? GOALS[0][0],
    steps: String(s.step_goal ?? 10000),
    routine: 'School day',
    wake: '07:00',
    gym: '17:30',
    do_routine: !s.onboarded,
    split: Object.keys(SPLIT_TEMPLATES)[0],
    do_split: !s.onboarded,
    do_targets: !s.onboarded,
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  // prefill weight from the latest log
  useEffect(() => {
    void supabase
      .from('daily_log')
      .select('weight_lb')
      .not('weight_lb', 'is', null)
      .order('date', { ascending: false })
      .limit(1)
      .then(({ data }) => {
        const w = (data as { weight_lb: number }[] | null)?.[0]?.weight_lb
        if (w) setV((p) => (p.weight ? p : { ...p, weight: String(Number(w)) }))
      })
  }, [])

  const set = (k: string) => (x: string | boolean) => setV((p) => ({ ...p, [k]: x }))
  const f = (field: Field) => <FieldInput key={field.key} field={field} value={v[field.key]} onChange={set(field.key)} />
  const heightIn = (Number(v.height) || 0) / (v.height_unit === 'cm' ? 2.54 : 1)
  const goal = GOALS.find((g) => g[0] === v.goal)?.[1] ?? 'cut'
  const age = Number(v.age)
  const canEstimate = heightIn > 40 && Number(v.weight) > 60 && age >= 13
  const est = canEstimate ? starterTargets({ weightLb: Number(v.weight), heightIn, age, sex: v.sex === 'Female' ? 'female' : 'male', goal }) : null

  async function finish() {
    setErr(null)
    if (v.do_targets && !est) return setErr('Fill in height, weight and age to create targets.')
    setBusy(true)
    try {
      await saveSettings({ tz: String(v.tz), height_in: heightIn ? Math.round(heightIn * 10) / 10 : s.height_in, goal, step_goal: Number(v.steps) || null, onboarded: true })

      if (v.do_routine) {
        const rows = ROUTINE_TEMPLATES[String(v.routine)](String(v.wake || '07:00'), String(v.gym || '17:30')).map((r, i) => ({ ...r, sort_order: i + 1 }))
        must(await supabase.from('routine_blocks').delete().gt('id', 0))
        must(await supabase.from('routine_blocks').insert(rows))
      }

      if (est && v.do_targets) {
        const t = est
        must(
          await supabase.from('targets').upsert(
            [
              { day_type: 'Training', ...t.Training, sort_order: 1 },
              { day_type: REST, ...t.Rest, sort_order: 2 },
            ],
            { onConflict: 'day_type' },
          ),
        )
      }

      if (v.do_split) {
        const tpl = SPLIT_TEMPLATES[String(v.split)]
        const { data: have } = await supabase.from('sessions').select('*')
        for (const [i, ses] of tpl.sessions.entries()) {
          if (!(have as Session[] | null)?.some((x) => x.name === ses.name)) must(await supabase.from('sessions').insert({ ...ses, sort_order: i + 1 }))
        }
        const { data: split } = await supabase.from('training_split').select('*')
        const types = v.do_targets ? { train: 'Training', rest: REST } : null
        for (const d of (split as SplitDay[] | null) ?? []) {
          const w = tpl.week[WEEK.indexOf(d.day)]
          must(await supabase.from('training_split').update({ workout: w, ...(types ? { carb_day: w === REST ? types.rest : types.train } : {}) }).eq('id', d.id))
        }
      } else if (v.do_targets) {
        // point the existing week at the new day types
        const { data: split } = await supabase.from('training_split').select('*')
        for (const d of (split as SplitDay[] | null) ?? []) {
          const rest = !d.workout || d.workout === REST
          must(await supabase.from('training_split').update({ carb_day: rest ? REST : 'Training' }).eq('id', d.id))
        }
      }
      celebrate('All set ✦', true)
      navigate('/plan?tab=meals')
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  const Section = ({ n, title, children }: { n: number; title: string; children: ReactNode }) => (
    <section className="card space-y-3 p-4">
      <p className="flex items-center gap-2 font-semibold">
        <span className="grid h-6 w-6 place-items-center rounded-full border border-white/25 text-xs text-dim">{n}</span>
        {title}
      </p>
      {children}
    </section>
  )

  return (
    <div className="space-y-4">
      <PageTitle>Setup</PageTitle>
      <p className="text-sm text-dim">{s.onboarded ? 'Change your basics or start over from a template. Nothing gets replaced unless you tick its box.' : 'A few questions to build your starting plan. You can change all of it later.'}</p>

      {Section({
        n: 1,
        title: 'You',
        children: (
          <>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              {f({ key: 'height', label: 'Height', type: 'number', step: '0.5', placeholder: '67' })}
              {f({ key: 'height_unit', label: 'Unit', type: 'select', options: ['in', 'cm'] })}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {f({ key: 'weight', label: 'Weight (lb)', type: 'number', step: '0.1' })}
              {f({ key: 'age', label: 'Age', type: 'number', step: '1' })}
              {f({ key: 'sex', label: 'Sex', type: 'select', options: ['Male', 'Female'] })}
            </div>
            {f({ key: 'tz', label: 'Time zone', type: 'select', options: [...new Set([String(v.tz), here, ...ZONES])] })}
            <p className="text-xs text-dim">Age is only used for the estimate below. It isn’t saved.</p>
          </>
        ),
      })}

      {Section({
        n: 2,
        title: 'Goal',
        children: (
          <>
            {f({ key: 'goal', label: 'Goal', type: 'select', options: GOALS.map((g) => g[0]) })}
            {f({ key: 'steps', label: 'Daily step goal', type: 'number', step: '500' })}
            {est ? (
              <div className="rounded-2xl border border-line bg-white/5 p-3 text-sm">
                <p className="text-dim">
                  Estimated maintenance: <span className="font-semibold text-text">{fmtInt(est.maintenance)} kcal</span>
                </p>
                <p className="mt-1">
                  Training days {fmtInt(est.Training.kcal)} kcal · {est.Training.protein_g}P {est.Training.carbs_g}C {est.Training.fat_g}F
                </p>
                <p>
                  Rest days {fmtInt(est.Rest.kcal)} kcal · {est.Rest.protein_g}P {est.Rest.carbs_g}C {est.Rest.fat_g}F
                </p>
                <p className="mt-1 text-xs text-dim">A starting point, not a rule. Adjust after 2–3 weeks of real weigh-ins.{age > 0 && age < 18 ? ' Under 18, cuts are kept gentle because you’re still growing.' : ''}</p>
              </div>
            ) : (
              <p className="text-xs text-dim">Fill in height, weight and age to see starting targets.</p>
            )}
            {f({ key: 'do_targets', label: 'Create Training + Rest day targets from this', type: 'checkbox' })}
          </>
        ),
      })}

      {Section({
        n: 3,
        title: 'Your day',
        children: (
          <>
            {f({ key: 'routine', label: 'Routine template', type: 'select', options: Object.keys(ROUTINE_TEMPLATES) })}
            <div className="grid grid-cols-2 gap-2">
              {f({ key: 'wake', label: 'Wake time', type: 'time' })}
              {f({ key: 'gym', label: 'Workout time', type: 'time' })}
            </div>
            {f({ key: 'do_routine', label: 'Replace my routine with this template', type: 'checkbox' })}
          </>
        ),
      })}

      {Section({
        n: 4,
        title: 'Training split',
        children: (
          <>
            {f({ key: 'split', label: 'Split', type: 'select', options: Object.keys(SPLIT_TEMPLATES) })}
            {f({ key: 'do_split', label: 'Replace my week with this split', type: 'checkbox' })}
          </>
        ),
      })}

      {err && <p className="text-sm text-bad">{err}</p>}
      <div className="flex justify-center gap-3 pb-4">
        {s.onboarded && (
          <button type="button" onClick={() => navigate(-1)} className="rounded-full border border-line px-5 py-2.5 text-sm font-semibold text-dim">
            Cancel
          </button>
        )}
        <GlowButton onClick={() => void finish()} disabled={busy}>
          {busy ? 'Saving…' : s.onboarded ? 'Save' : 'Build my plan'}
        </GlowButton>
      </div>
    </div>
  )
}
