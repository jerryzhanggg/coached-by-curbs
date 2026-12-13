import { useEffect, useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { must, supabase } from '../lib/supabase'
import type { MealItem, MealTiming, RoutineBlock, SplitDay } from '../lib/supabase'
import { nowMinutes } from '../lib/format'
import { ROUTINE_TEMPLATES, WEEK, clockLabel, hhmm, hm, mealMinute, timingLabel } from '../lib/plan'
import type { Day } from '../lib/plan'
import { EditSheet, numOrNull, str, textOrNull } from '../components/ui'
import type { Field, Values } from '../components/ui'

type Group = { name: string; items: MealItem[] }
type Slot = { min: number | null; title: string; detail?: string | null; kind: 'routine' | 'meal' | 'lift'; meal?: Group }

const KINDS: [RoutineBlock['kind'], string][] = [
  ['routine', 'Routine'],
  ['wake', 'Wake up'],
  ['lift', 'Workout'],
  ['sleep', 'Bedtime'],
]
const ANCHORS: [RoutineBlock['anchor'], string][] = [
  ['clock', 'At a set time'],
  ['wake', 'After waking'],
  ['lift', 'Around the workout'],
]
const ONLY: [RoutineBlock['only_on'], string][] = [
  ['any', 'Every day'],
  ['training', 'Training days only'],
  ['rest', 'Rest days only'],
]
const label = <T extends string>(pairs: [T, string][], v: T) => pairs.find((p) => p[0] === v)?.[1] ?? pairs[0][1]
const value = <T extends string>(pairs: [T, string][], l: unknown) => pairs.find((p) => p[1] === l)?.[0] ?? pairs[0][0]

/** The day as a timeline: routine blocks plus the day type's meals, each at its own time. */
export function DayTimeline({
  groups,
  dayType,
  day,
  weekday,
  workout,
  timing,
}: {
  groups: Group[]
  dayType: string
  day: Day
  weekday: string
  workout: string | null
  timing: MealTiming[]
}) {
  const slots: Slot[] = [
    ...day.blocks.map(({ block, min }) => ({
      min,
      title: block.kind === 'lift' && workout ? workout : block.title,
      detail: block.detail,
      kind: block.kind === 'lift' ? ('lift' as const) : ('routine' as const),
    })),
    ...groups.map((g) => ({ min: mealMinute(timing.find((t) => t.day_type === dayType && t.meal === g.name), day), title: g.name, kind: 'meal' as const, meal: g })),
  ].sort((a, b) => (a.min ?? 9999) - (b.min ?? 9999))

  // what's happening right now: the last slot that has started, re-checked every 30 s
  const [nowMin, setNowMin] = useState(nowMinutes)
  useEffect(() => {
    const id = setInterval(() => setNowMin(nowMinutes()), 30000)
    return () => clearInterval(id)
  }, [])
  let current = -1
  slots.forEach((s, i) => {
    if (s.min !== null && s.min <= nowMin) current = i
  })
  const dot: Record<Slot['kind'], string> = {
    routine: 'bg-white/30',
    meal: 'bg-chrome shadow-[0_0_10px_rgb(255_255_255_/_0.6)]',
    lift: 'bg-chrome shadow-[0_0_10px_rgb(255_255_255_/_0.6)]',
  }
  return (
    <section className="card p-4">
      <p className="mb-3 hidden text-xs text-dim sm:block">
        {weekday} · {dayType} day
      </p>
      {slots.length === 0 && <p className="text-sm text-dim">Nothing here yet. Add your routine below.</p>}
      <ol className="relative ml-1.5 space-y-3.5 border-l border-line pl-5">
        {slots.map((s, i) => (
          <li key={i} className={`relative transition-opacity ${current >= 0 && i < current ? 'opacity-45' : ''}`}>
            {i === current && <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 animate-ping rounded-full bg-mint/70" />}
            <span className={`absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ${i === current ? 'bg-mint shadow-[0_0_12px_rgb(159_245_208_/_0.9)]' : dot[s.kind]}`} />
            <p className={`text-[11px] font-semibold uppercase tracking-widest ${i === current ? 'text-mint' : 'text-dim'}`}>
              {s.min === null ? 'Anytime' : clockLabel(s.min)}
              {i === current && <span className="ml-2 rounded-full bg-mint/15 px-1.5 py-0.5 text-[10px] text-mint">Now</span>}
            </p>
            {s.meal ? (
              <>
                <p className={`font-semibold ${i === current ? 'text-mint' : ''}`}>{s.meal.name.split(':')[0]}</p>
                <p className="text-sm text-dim">{s.meal.items.map((m) => `${m.food.split(' (')[0]}${m.amount !== null ? ` ${Number(m.amount)}` : ''}`).join(' · ')}</p>
                {s.meal.name.includes(':') && <p className="hidden text-xs text-dim/80 sm:block">{s.meal.name.slice(s.meal.name.indexOf(':') + 1).trim()}</p>}
              </>
            ) : (
              <>
                <p className={`font-semibold ${i === current ? 'text-mint' : ''}`}>{s.title}</p>
                {s.detail && <p className="text-sm text-dim">{s.detail}</p>}
              </>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}

/** List of routine blocks with an editor, plus starter templates. */
export function RoutineEditor({ blocks, reload }: { blocks: RoutineBlock[]; reload: () => void }) {
  const [editing, setEditing] = useState<Partial<RoutineBlock> | null>(null)
  const [template, setTemplate] = useState(false)
  const sorted = [...blocks].sort((a, b) => (hm(a.clock) ?? 0) - (hm(b.clock) ?? 0))

  const fields: Field[] = [
    { key: 'title', label: 'Name', type: 'text', placeholder: 'Study hall' },
    { key: 'detail', label: 'Detail (optional)', type: 'text', placeholder: 'until 9:30' },
    { key: 'kind', label: 'Type', type: 'select', options: KINDS.map((k) => k[1]) },
    { key: 'anchor', label: 'When', type: 'select', options: ANCHORS.map((k) => k[1]) },
    { key: 'clock', label: 'Time (for “At a set time”)', type: 'time' },
    { key: 'offset', label: 'Minutes after (use − for before)', type: 'number', step: '5', placeholder: '35' },
    { key: 'only_on', label: 'Which days', type: 'select', options: ONLY.map((k) => k[1]) },
    ...WEEK.map((d) => ({ key: `d_${d}`, label: d, type: 'checkbox' as const })),
  ]
  const initial = (b: Partial<RoutineBlock>): Values => ({
    title: str(b.title),
    detail: str(b.detail),
    kind: label(KINDS, b.kind ?? 'routine'),
    anchor: label(ANCHORS, b.anchor ?? 'clock'),
    clock: b.clock ?? '',
    offset: str(b.offset_min ?? ''),
    only_on: label(ONLY, b.only_on ?? 'any'),
    ...Object.fromEntries(WEEK.map((d) => [`d_${d}`, (b.days ?? WEEK).includes(d)])),
  })

  return (
    <section className="card p-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="font-semibold">Your routine</p>
        <button type="button" onClick={() => setTemplate(true)} className="text-xs font-semibold text-dim underline-offset-4 hover:underline">
          Start from a template
        </button>
      </div>
      <ul className="divide-y divide-line">
        {sorted.map((b) => (
          <li key={b.id}>
            <button type="button" onClick={() => setEditing(b)} className="flex w-full items-center justify-between gap-3 py-2.5 text-left text-sm">
              <span className="min-w-0">
                <span className="font-semibold">{b.title}</span>
                <span className="block truncate text-xs text-dim">
                  {timingLabel(b.anchor, b.offset_min, b.clock).replace('the workout starts', 'workout')} · {b.days.length === 7 ? label(ONLY, b.only_on) : b.days.map((d) => d.slice(0, 3)).join(' ')}
                </span>
              </span>
              <Pencil size={14} className="shrink-0 text-dim" />
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => setEditing({})} className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-dim">
        <Plus size={15} /> Add to routine
      </button>

      <EditSheet
        open={editing !== null}
        title={editing?.id ? 'Edit routine' : 'Add to routine'}
        fields={fields}
        initial={initial(editing ?? {})}
        onClose={() => setEditing(null)}
        onSave={async (v) => {
          const title = textOrNull(v.title)
          if (!title) throw new Error('Give it a name')
          const days = WEEK.filter((d) => v[`d_${d}`] === true)
          if (!days.length) throw new Error('Pick at least one day')
          const anchor = value(ANCHORS, v.anchor)
          const clock = textOrNull(v.clock)
          if (anchor === 'clock' && !clock) throw new Error('Set a time')
          const row = {
            title,
            detail: textOrNull(v.detail),
            kind: value(KINDS, v.kind),
            anchor,
            clock: clock ?? (editing?.clock || '12:00'),
            offset_min: Math.round(numOrNull(v.offset) ?? 0),
            only_on: value(ONLY, v.only_on),
            days,
          }
          if (editing?.id) must(await supabase.from('routine_blocks').update(row).eq('id', editing.id))
          else must(await supabase.from('routine_blocks').insert({ ...row, sort_order: blocks.length + 1 }))
          reload()
        }}
        onDelete={
          editing?.id
            ? async () => {
                must(await supabase.from('routine_blocks').delete().eq('id', editing.id as number))
                reload()
              }
            : undefined
        }
      />
      <EditSheet
        open={template}
        title="Start from a template"
        saveLabel="Replace my routine"
        fields={[
          { key: 'name', label: 'Template', type: 'select', options: Object.keys(ROUTINE_TEMPLATES) },
          { key: 'wake', label: 'Wake time', type: 'time' },
          { key: 'gym', label: 'Workout time', type: 'time' },
        ]}
        initial={{ name: 'School day', wake: hhmm(hm(blocks.find((b) => b.kind === 'wake')?.clock) ?? 420), gym: hhmm(hm(blocks.find((b) => b.kind === 'lift')?.clock) ?? 1050) }}
        onClose={() => setTemplate(false)}
        onSave={async (v) => {
          const make = ROUTINE_TEMPLATES[String(v.name)]
          if (!make) return
          const rows = make(String(v.wake || '07:00'), String(v.gym || '17:30')).map((r, i) => ({ ...r, sort_order: i + 1 }))
          must(await supabase.from('routine_blocks').delete().gt('id', 0))
          must(await supabase.from('routine_blocks').insert(rows))
          reload()
        }}
      />
    </section>
  )
}

const MEAL_ANCHORS: [MealTiming['anchor'], string][] = [
  ['clock', 'At a set time'],
  ['wake', 'After waking'],
  ['lift', 'Around the workout'],
  ['bed', 'Before bed'],
]

/** Edit when one meal happens. */
export function MealTimingSheet({ target, onClose, reload }: { target: { dayType: string; meal: string; timing?: MealTiming } | null; onClose: () => void; reload: () => void }) {
  const t = target?.timing
  return (
    <EditSheet
      open={target !== null}
      title={target ? `When: ${target.meal.split(':')[0]}` : ''}
      fields={[
        { key: 'anchor', label: 'Timing', type: 'select', options: MEAL_ANCHORS.map((a) => a[1]) },
        { key: 'clock', label: 'Time (for “At a set time”)', type: 'time' },
        { key: 'offset', label: 'Minutes after (use − for before)', type: 'number', step: '5', placeholder: '−30' },
      ]}
      initial={{ anchor: label(MEAL_ANCHORS, t?.anchor ?? 'clock'), clock: t?.clock ?? '', offset: str(t?.offset_min ?? '') }}
      onClose={onClose}
      onSave={async (v) => {
        if (!target) return
        const anchor = value(MEAL_ANCHORS, v.anchor)
        const clock = textOrNull(v.clock)
        if (anchor === 'clock' && !clock) throw new Error('Set a time')
        must(
          await supabase
            .from('meal_timing')
            .upsert({ day_type: target.dayType, meal: target.meal, anchor, clock, offset_min: Math.round(numOrNull(v.offset) ?? 0) }, { onConflict: 'day_type,meal' }),
        )
        reload()
      }}
    />
  )
}

export type { SplitDay }
