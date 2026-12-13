import { useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { must, supabase } from '../lib/supabase'
import type { Session, SplitDay, Target } from '../lib/supabase'
import { todayName } from '../lib/format'
import { REST, SPLIT_TEMPLATES, orderedTypes } from '../lib/plan'
import { EditSheet, Pill, str, textOrNull } from '../components/ui'

/** Split builder: your sessions, and which session + day type falls on each day of the week. */
export function Training({ split, sessions, targets, reload }: { split: SplitDay[]; sessions: Session[]; targets: Target[]; reload: () => void }) {
  const [editing, setEditing] = useState<SplitDay | null>(null)
  const [session, setSession] = useState<Partial<Session> | null>(null)
  const [template, setTemplate] = useState(false)
  const today = todayName()
  const types = orderedTypes(targets).map((t) => t.day_type)
  const names = [...sessions].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))

  return (
    <>
      <section className="card p-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="font-semibold">Sessions</p>
          <button type="button" onClick={() => setTemplate(true)} className="text-xs font-semibold text-dim underline-offset-4 hover:underline">
            Use a split template
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {names.map((s) => (
            <button key={s.id} type="button" onClick={() => setSession(s)} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-semibold">
              {s.name}
              {s.code && s.code !== s.name && <span className="text-xs font-normal text-dim">{s.code}</span>}
              <Pencil size={12} className="text-dim" />
            </button>
          ))}
          <button type="button" onClick={() => setSession({})} className="inline-flex items-center gap-1 rounded-full border border-dashed border-line px-3 py-1.5 text-sm text-dim">
            <Plus size={14} /> Add
          </button>
        </div>
        <p className="mt-2 hidden text-xs text-dim sm:block">A lift shows up in a session when its “Days” on the Lifts page mentions the session’s name or short code.</p>
      </section>

      <ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-2 lg:space-y-0">
        {split.map((d) => (
          <li key={d.id}>
            <button type="button" onClick={() => setEditing(d)} className={`card flex w-full items-center justify-between gap-3 px-4 py-3 text-left ${d.day === today ? 'card-hot' : ''}`}>
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-dim">
                  {d.day}
                  {d.day === today ? ' · today' : ''}
                </p>
                <p className="font-semibold">{d.workout}</p>
              </div>
              {d.carb_day && <Pill tone="quiet">{d.carb_day}</Pill>}
            </button>
          </li>
        ))}
      </ul>

      <EditSheet
        open={editing !== null}
        title={editing ? editing.day : ''}
        fields={[
          { key: 'workout', label: 'Session', type: 'select', options: [...names.map((s) => s.name), REST] },
          { key: 'carb_day', label: 'Day type', type: 'select', options: types },
        ]}
        initial={{ workout: editing?.workout && [...names.map((s) => s.name), REST].includes(editing.workout) ? editing.workout : REST, carb_day: editing?.carb_day ?? types[0] ?? '' }}
        onClose={() => setEditing(null)}
        onSave={async (v) => {
          if (!editing) return
          must(await supabase.from('training_split').update({ workout: String(v.workout), carb_day: String(v.carb_day) }).eq('id', editing.id))
          reload()
        }}
      />

      <EditSheet
        open={session !== null}
        title={session?.id ? 'Edit session' : 'New session'}
        fields={[
          { key: 'name', label: 'Name', type: 'text', placeholder: 'Upper' },
          { key: 'code', label: 'Short code (matches lift “Days”)', type: 'text', placeholder: 'UP' },
        ]}
        initial={{ name: str(session?.name), code: str(session?.code) }}
        onClose={() => setSession(null)}
        onSave={async (v) => {
          const name = textOrNull(v.name)
          if (!name) throw new Error('Name the session')
          const row = { name, code: textOrNull(v.code) ?? name }
          if (session?.id) {
            must(await supabase.from('sessions').update(row).eq('id', session.id))
            // keep the week pointing at the renamed session
            if (session.name && session.name !== name) must(await supabase.from('training_split').update({ workout: name }).eq('workout', session.name))
          } else must(await supabase.from('sessions').insert({ ...row, sort_order: names.length + 1 }))
          reload()
        }}
        onDelete={
          session?.id
            ? async () => {
                if (split.some((d) => d.workout === session.name)) throw new Error('This session is still on your week. Change those days first.')
                must(await supabase.from('sessions').delete().eq('id', session.id as number))
                reload()
              }
            : undefined
        }
      />

      <EditSheet
        open={template}
        title="Use a split template"
        saveLabel="Replace my week"
        fields={[
          { key: 'name', label: 'Split', type: 'select', options: Object.keys(SPLIT_TEMPLATES) },
          { key: 'train', label: 'Day type on training days', type: 'select', options: types },
          { key: 'rest', label: 'Day type on rest days', type: 'select', options: types },
        ]}
        initial={{ name: Object.keys(SPLIT_TEMPLATES)[0], train: types[0] ?? '', rest: types.at(-1) ?? '' }}
        onClose={() => setTemplate(false)}
        onSave={async (v) => {
          const t = SPLIT_TEMPLATES[String(v.name)]
          if (!t) return
          for (const [i, s] of t.sessions.entries()) {
            if (!sessions.some((x) => x.name === s.name)) must(await supabase.from('sessions').insert({ ...s, sort_order: sessions.length + i + 1 }))
          }
          for (const d of split) {
            const w = t.week[['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].indexOf(d.day)]
            must(await supabase.from('training_split').update({ workout: w, carb_day: w === REST ? String(v.rest) : String(v.train) }).eq('id', d.id))
          }
          reload()
        }}
      />
    </>
  )
}
