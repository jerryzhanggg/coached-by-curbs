import { useState } from 'react'
import { Camera, Moon } from 'lucide-react'
import { CardioBar } from '../components/GymMode'
import { must, supabase } from '../lib/supabase'
import type { LogRow, SplitDay, Target } from '../lib/supabase'
import { fmt, fmtInt, getTZ, niceDate, todayISO } from '../lib/format'
import { EditSheet, Loading, PageTitle, GlowButton, numOrNull, str, textOrNull, useData } from '../components/ui'
import type { Field, Values } from '../components/ui'

const FIELDS: Field[] = [
  { key: 'date', label: 'Date', type: 'date' },
  { key: 'weight_lb', label: 'Weight (lb)', type: 'number', step: '0.1', placeholder: '150.2' },
  { key: 'steps', label: 'Steps', type: 'number', step: '1', placeholder: '20000' },
  { key: 'cardio_am_min', label: 'Morning cardio (min)', type: 'number', step: '1', placeholder: '20' },
  { key: 'cardio_pre_min', label: 'Cardio before lifting (min)', type: 'number', step: '1', placeholder: '10' },
  { key: 'cardio_post_min', label: 'Cardio after lifting (min)', type: 'number', step: '1', placeholder: '10' },
  { key: 'kcal_in', label: 'Calories eaten (synced from Cronometer)', type: 'number', step: '1' },
  { key: 'protein_in', label: 'Protein eaten (g)', type: 'number', step: '1' },
  { key: 'carbs_in', label: 'Carbs eaten (g)', type: 'number', step: '1' },
  { key: 'fat_in', label: 'Fat eaten (g)', type: 'number', step: '1' },
  { key: 'bed_time', label: 'Fell asleep', type: 'time' },
  { key: 'wake_time', label: 'Woke up', type: 'time' },
  { key: 'waist_in', label: 'Waist (in)', type: 'number', step: '0.01', placeholder: '27.05' },
  { key: 'photos_taken', label: 'Progress photos taken', type: 'checkbox' },
  { key: 'note', label: 'Note', type: 'textarea' },
]

/** Hours between falling asleep (the night before) and waking, e.g. 23:10 → 06:20 = 7.2 h. */
function sleepHours(bed: string | boolean | undefined, wake: string | boolean | undefined) {
  if (typeof bed !== 'string' || typeof wake !== 'string' || !bed || !wake) return null
  const m = (t: string) => {
    const [h, mm] = t.split(':').map(Number)
    return h * 60 + mm
  }
  let d = m(wake) - m(bed)
  if (d <= 0) d += 24 * 60
  return Math.round((d / 60) * 10) / 10
}

const clock = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

const toValues = (r: Partial<LogRow>): Values => ({
  date: r.date ?? todayISO(),
  weight_lb: str(r.weight_lb),
  steps: str(r.steps),
  kcal_in: str(r.kcal_in),
  protein_in: str(r.protein_in),
  carbs_in: str(r.carbs_in),
  fat_in: str(r.fat_in),
  cardio_am_min: str(r.cardio_am_min),
  cardio_pre_min: str(r.cardio_pre_min),
  cardio_post_min: str(r.cardio_post_min),
  bed_time: r.bed_time ?? '',
  wake_time: r.wake_time ?? '',
  sleep_h: str(r.sleep_h),
  waist_in: str(r.waist_in),
  photos_taken: r.photos_taken ?? false,
  note: str(r.note),
})

const toRow = (v: Values) => ({
  date: String(v.date),
  weight_lb: numOrNull(v.weight_lb),
  steps: numOrNull(v.steps),
  kcal_in: numOrNull(v.kcal_in),
  protein_in: numOrNull(v.protein_in),
  carbs_in: numOrNull(v.carbs_in),
  fat_in: numOrNull(v.fat_in),
  cardio_am_min: numOrNull(v.cardio_am_min),
  cardio_pre_min: numOrNull(v.cardio_pre_min),
  cardio_post_min: numOrNull(v.cardio_post_min),
  bed_time: textOrNull(v.bed_time),
  wake_time: textOrNull(v.wake_time),
  sleep_h: sleepHours(v.bed_time, v.wake_time) ?? numOrNull(v.sleep_h),
  waist_in: numOrNull(v.waist_in),
  photos_taken: v.photos_taken === true,
  note: textOrNull(v.note),
})

const SLEEP_FIELDS: Field[] = [
  { key: 'bed_time', label: 'Fell asleep', type: 'time' },
  { key: 'wake_time', label: 'Woke up (fill in tomorrow morning)', type: 'time' },
]

/** Which day tonight's sleep counts toward: the morning you wake up (after midnight, that's today). */
function sleepDate() {
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: getTZ(), hour: 'numeric', hourCycle: 'h23' }).format(new Date()))
  if (hour < 5) return todayISO()
  const d = new Date(`${todayISO()}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

export default function Log() {
  const { data: all, error, reload } = useData(async () => {
    const [logs, targets, split] = await Promise.all([
      supabase.from('daily_log').select('*').order('date', { ascending: false }),
      supabase.from('targets').select('*'),
      supabase.from('training_split').select('*'),
    ])
    return { logs: must<LogRow[]>(logs), targets: must<Target[]>(targets), split: must<SplitDay[]>(split) }
  })
  const data = all?.logs
  // the target for a date: that weekday's day type in the split
  const targetFor = (date: string) => {
    const weekday = new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })
    const type = all?.split.find((d) => d.day === weekday)?.carb_day
    return all?.targets.find((t) => t.day_type === type)
  }
  const [editing, setEditing] = useState<Partial<LogRow> | null>(null)
  const [sleepOnly, setSleepOnly] = useState(false)
  if (!data) return <Loading error={error} />
  const today = data.find((r) => r.date === todayISO())
  const openSleep = () => {
    const d = sleepDate()
    setSleepOnly(true)
    setEditing(data.find((r) => r.date === d) ?? { date: d })
  }

  return (
    <div>
      <PageTitle
        right={
          <div className="flex gap-2">
            <button type="button" onClick={openSleep} aria-label="Log tonight's sleep" className="pill inline-flex h-10 items-center gap-1.5 rounded-full border border-line px-3 text-sm font-semibold text-dim hover:text-text">
              <Moon size={16} /> <span className="hidden sm:inline">Tonight’s</span> sleep
            </button>
            <GlowButton
              onClick={() => {
                setSleepOnly(false)
                setEditing(today ?? { date: todayISO() })
              }}
            >
              {today ? 'Edit today' : '+ Today'}
            </GlowButton>
          </div>
        }
      >
        Daily log
      </PageTitle>
      <CardioBar items={[{ key: 'cardio_am_min', label: 'Morning cardio', minutes: 20 }]} onSaved={reload} className="mb-3" />
      <ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-2 lg:space-y-0">
        {data.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => {
                setSleepOnly(false)
                setEditing(r)
              }} className={`card flex w-full items-center justify-between gap-3 px-4 py-3 text-left ${r.date === todayISO() ? 'card-hot' : ''}`}>
              <div>
                <p className="font-semibold">{niceDate(r.date, true)}</p>
                <p className="text-xs text-dim">
                  {[r.steps !== null && `${fmtInt(r.steps)} steps`, (r.cardio_am_min || r.cardio_pre_min || r.cardio_post_min) && `cardio ${(r.cardio_am_min ?? 0) + (r.cardio_pre_min ?? 0) + (r.cardio_post_min ?? 0)} min`, r.sleep_h !== null ? `${fmt(r.sleep_h)} h sleep` : r.bed_time && `asleep ${clock(r.bed_time)}`, r.waist_in !== null && `${fmt(r.waist_in, 2)} in waist`, r.note].filter(Boolean).join(' · ') || (r.kcal_in != null ? '' : 'Weight only')}
                </p>
                {r.kcal_in != null && <Macros r={r} target={targetFor(r.date)} />}
              </div>
              <div className="flex items-center gap-2">
                {r.photos_taken && <Camera size={14} className="text-chrome" />}
                <span className="font-display text-lg font-bold tabular-nums">{fmt(r.weight_lb)}</span>
              </div>
            </button>
          </li>
        ))}
      </ul>
      <EditSheet
        open={editing !== null}
        title={sleepOnly ? `Sleep · night before ${niceDate(editing?.date ?? todayISO())}` : editing?.id ? `Edit ${niceDate(editing.date ?? todayISO())}` : 'New entry'}
        fields={sleepOnly ? SLEEP_FIELDS : FIELDS}
        initial={toValues(editing ?? {})}
        onClose={() => setEditing(null)}
        onSave={async (v) => {
          if (sleepOnly) {
            // only touch the sleep columns, so tomorrow's weight and steps stay as they are
            const bed = typeof v.bed_time === 'string' && v.bed_time ? v.bed_time : null
            const wake = typeof v.wake_time === 'string' && v.wake_time ? v.wake_time : null
            must(await supabase.from('daily_log').upsert({ date: editing?.date ?? sleepDate(), bed_time: bed, wake_time: wake, sleep_h: sleepHours(bed ?? undefined, wake ?? undefined) }, { onConflict: 'date' }))
            reload()
            return
          }
          const row = toRow(v)
          if (editing?.id) must(await supabase.from('daily_log').update(row).eq('id', editing.id))
          else must(await supabase.from('daily_log').upsert(row, { onConflict: 'date' }))
          reload()
        }}
        onDelete={
          editing?.id
            ? async () => {
                must(await supabase.from('daily_log').delete().eq('id', editing.id as number))
                reload()
              }
            : undefined
        }
      />
    </div>
  )
}

/** What you ate that day (from Cronometer) against that day's target. */
function Macros({ r, target }: { r: LogRow; target?: Target }) {
  const kcal = Number(r.kcal_in ?? 0)
  const goal = target?.kcal ? Number(target.kcal) : null
  const pct = goal ? Math.min(100, (kcal / goal) * 100) : 0
  return (
    <div className="mt-1.5 max-w-[15rem]">
      <p className="text-xs tabular-nums">
        <span className="font-semibold text-text">{fmtInt(kcal)}</span>
        {goal && <span className="text-dim"> / {fmtInt(goal)} kcal</span>}
        <span className="text-dim">
          {' '}
          · {fmtInt(r.protein_in)}P · {fmtInt(r.carbs_in)}C · {fmtInt(r.fat_in)}F
        </span>
      </p>
      {goal && (
        <div className="mt-1 h-1 rounded-full bg-white/10">
          <div className="h-1 rounded-full bg-mint" style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  )
}
