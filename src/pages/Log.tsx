import { useState } from 'react'
import { Camera } from 'lucide-react'
import { must, supabase } from '../lib/supabase'
import type { LogRow } from '../lib/supabase'
import { fmt, fmtInt, niceDate, todayISO } from '../lib/format'
import { EditSheet, Loading, PageTitle, GlowButton, numOrNull, str, textOrNull, useData } from '../components/ui'
import type { Field, Values } from '../components/ui'

const FIELDS: Field[] = [
  { key: 'date', label: 'Date', type: 'date' },
  { key: 'weight_lb', label: 'Weight (lb)', type: 'number', step: '0.1', placeholder: '150.2' },
  { key: 'steps', label: 'Steps', type: 'number', step: '1', placeholder: '20000' },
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

const toValues = (r: Partial<LogRow>): Values => ({
  date: r.date ?? todayISO(),
  weight_lb: str(r.weight_lb),
  steps: str(r.steps),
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
  bed_time: textOrNull(v.bed_time),
  wake_time: textOrNull(v.wake_time),
  sleep_h: sleepHours(v.bed_time, v.wake_time) ?? numOrNull(v.sleep_h),
  waist_in: numOrNull(v.waist_in),
  photos_taken: v.photos_taken === true,
  note: textOrNull(v.note),
})

export default function Log() {
  const { data, error, reload } = useData(async () => must<LogRow[]>(await supabase.from('daily_log').select('*').order('date', { ascending: false })))
  const [editing, setEditing] = useState<Partial<LogRow> | null>(null)
  if (!data) return <Loading error={error} />
  const today = data.find((r) => r.date === todayISO())

  return (
    <div>
      <PageTitle right={<GlowButton onClick={() => setEditing(today ?? { date: todayISO() })}>{today ? 'Edit today' : '+ Today'}</GlowButton>}>Daily log</PageTitle>
      <ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-2 lg:space-y-0">
        {data.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => setEditing(r)} className={`card flex w-full items-center justify-between gap-3 px-4 py-3 text-left ${r.date === todayISO() ? 'card-hot' : ''}`}>
              <div>
                <p className="font-semibold">{niceDate(r.date, true)}</p>
                <p className="text-xs text-dim">
                  {[r.steps !== null && `${fmtInt(r.steps)} steps`, r.sleep_h !== null && `${fmt(r.sleep_h)} h sleep`, r.waist_in !== null && `${fmt(r.waist_in, 2)} in waist`, r.note].filter(Boolean).join(' · ') || 'Weight only'}
                </p>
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
        title={editing?.id ? `Edit ${niceDate(editing.date ?? todayISO())}` : 'New entry'}
        fields={FIELDS}
        initial={toValues(editing ?? {})}
        onClose={() => setEditing(null)}
        onSave={async (v) => {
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
