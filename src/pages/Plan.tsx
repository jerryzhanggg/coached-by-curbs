import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Plus, RefreshCw } from 'lucide-react'
import { must, supabase } from '../lib/supabase'
import type { LogRow, DayType, MealItem, SplitDay, Target } from '../lib/supabase'
import { fmtInt, todayISO, todayName } from '../lib/format'
import { EditSheet, GlowButton, Loading, PageTitle, Pill, Segmented, numOrNull, str, textOrNull, useData } from '../components/ui'

type Tab = 'training' | 'meals' | 'targets'
const DAY_TYPES: DayType[] = ['High', 'Medium', 'Rest']

async function load() {
  const [split, meals, targets, today] = await Promise.all([
    supabase.from('training_split').select('*').order('sort_order'),
    supabase.from('meal_items').select('*').order('sort_order'),
    supabase.from('targets').select('*'),
    supabase.from('daily_log').select('*').eq('date', todayISO()),
  ])
  return { split: must<SplitDay[]>(split), meals: must<MealItem[]>(meals), targets: must<Target[]>(targets), today: ((today.data ?? [])[0] ?? null) as LogRow | null }
}

export default function Plan() {
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab | null) ?? 'training'
  const { data, error, reload } = useData(load)
  if (!data) return <Loading error={error} />
  const todayCarb = data.split.find((d) => d.day === todayName())?.carb_day ?? 'Medium'
  return (
    <div className="space-y-4">
      <PageTitle>Plan</PageTitle>
      <Segmented<Tab>
        value={tab}
        onChange={(t) => setParams({ tab: t }, { replace: true })}
        options={[
          { value: 'training', label: 'Training' },
          { value: 'meals', label: 'Meals' },
          { value: 'targets', label: 'Targets' },
        ]}
      />
      {tab === 'training' && <Training split={data.split} reload={reload} />}
      {tab === 'meals' && <Meals meals={data.meals} targets={data.targets} split={data.split} todayCarb={todayCarb} today={data.today} reload={reload} />}
      {tab === 'targets' && <Targets targets={data.targets} reload={reload} />}
    </div>
  )
}

function Training({ split, reload }: { split: SplitDay[]; reload: () => void }) {
  const [editing, setEditing] = useState<SplitDay | null>(null)
  const today = todayName()
  return (
    <>
      <ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-2 lg:space-y-0">
        {split.map((d) => (
          <li key={d.id}>
            <button type="button" onClick={() => setEditing(d)} className={`card flex w-full items-center justify-between gap-3 px-4 py-3 text-left ${d.day === today ? 'card-hot' : ''}`}>
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-dim">{d.day}{d.day === today ? ' · today' : ''}</p>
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
          { key: 'workout', label: 'Workout', type: 'text' },
          { key: 'carb_day', label: 'Carb day', type: 'select', options: DAY_TYPES },
        ]}
        initial={{ workout: str(editing?.workout), carb_day: editing?.carb_day ?? 'Medium' }}
        onClose={() => setEditing(null)}
        onSave={async (v) => {
          if (!editing) return
          must(await supabase.from('training_split').update({ workout: textOrNull(v.workout), carb_day: String(v.carb_day) }).eq('id', editing.id))
          reload()
        }}
      />
    </>
  )
}

/** Today's intake, filled in each night by the iPhone Shortcut (Cronometer → Apple Health → app). */
function Intake({ today, target }: { today: LogRow | null; target?: Target }) {
  const rows = [
    { label: 'kcal', got: today?.kcal_in, goal: target?.kcal },
    { label: 'Protein', got: today?.protein_in, goal: target?.protein_g },
    { label: 'Carbs', got: today?.carbs_in, goal: target?.carbs_g },
    { label: 'Fat', got: today?.fat_in, goal: target?.fat_g },
  ]
  const synced = today?.intake_synced_at ? new Date(today.intake_synced_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null
  return (
    <section className="card px-4 py-3">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-semibold">Today's intake</p>
        <span className="flex items-center gap-1 text-xs text-dim">
          <RefreshCw size={12} /> {synced ? `Synced ${synced}` : 'Syncs from Cronometer tonight'}
        </span>
      </div>
      <div className="grid grid-cols-[1.5fr_1fr_1fr_1fr] gap-2">
        {rows.map((r) => {
          const got = r.got === null || r.got === undefined ? null : Number(r.got)
          const goal = r.goal === null || r.goal === undefined ? null : Number(r.goal)
          const pct = got !== null && goal ? Math.min(100, (got / goal) * 100) : 0
          return (
            <div key={r.label} className="min-w-0">
              <p className="text-[11px] text-dim">{r.label}</p>
              <p className="whitespace-nowrap text-sm font-semibold tabular-nums">
                {got === null ? '—' : fmtInt(got)}
                <span className="text-xs font-normal text-dim"> / {fmtInt(goal)}</span>
              </p>
              <div className="mt-1 h-1 rounded-full bg-white/10">
                <div className="h-1 rounded-full bg-mint" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function Meals({ meals, targets, split, todayCarb, today, reload }: { meals: MealItem[]; targets: Target[]; split: SplitDay[]; todayCarb: DayType; today: LogRow | null; reload: () => void }) {
  const [day, setDay] = useState<DayType>(todayCarb)
  const [view, setView] = useState<'timeline' | 'meals'>('timeline')
  const [editing, setEditing] = useState<Partial<MealItem> | null>(null)
  const rows = meals.filter((m) => m.day_type === day)
  const groups: { name: string; items: MealItem[] }[] = []
  for (const r of rows) {
    const name = r.meal?.trim() || 'Other'
    const g = groups.find((x) => x.name === name)
    if (g) g.items.push(r)
    else groups.push({ name, items: [r] })
  }
  const target = targets.find((t) => t.day_type === day)
  const isToday = day === todayCarb

  return (
    <>
      <Segmented<DayType> value={day} onChange={setDay} options={DAY_TYPES.map((d) => ({ value: d, label: d === todayCarb ? `${d} •` : d }))} />
      <div className="flex items-center justify-between text-sm text-dim">
        <span>{fmtInt(target?.kcal)} kcal · {fmtInt(target?.protein_g)}P · {fmtInt(target?.carbs_g)}C · {fmtInt(target?.fat_g)}F</span>
      </div>
      {isToday && <Intake today={today} target={target} />}
      <Segmented<'timeline' | 'meals'>
        value={view}
        onChange={setView}
        options={[
          { value: 'timeline', label: 'Day timeline' },
          { value: 'meals', label: 'Meal cards' },
        ]}
      />
      {view === 'timeline' && <DayTimeline groups={groups} dayType={day} split={split} />}
      {view === 'meals' && (
        <>
      <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0">
        {groups.map((g, i) => {
          const [title, sub] = g.name.includes(':') ? [g.name.slice(0, g.name.indexOf(':')), g.name.slice(g.name.indexOf(':') + 1).trim()] : [g.name, '']
          return (
            <motion.section key={g.name} className="card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <div className="flex items-center gap-3 border-b border-line px-4 py-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/25 text-xs font-bold text-dim">{i + 1}</span>
                <div className="min-w-0">
                  <p className="font-semibold">{title}</p>
                  {sub && <p className="text-xs text-dim">{sub}</p>}
                </div>
              </div>
              <ul className="divide-y divide-line">
                {g.items.map((m) => (
                  <li key={m.id}>
                    <button type="button" onClick={() => setEditing(m)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-white/5 [li:last-child>&]:rounded-b-[20px]">
                      <span>{m.food}</span>
                      <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-xs font-semibold tabular-nums">{m.amount === null ? '—' : Number(m.amount)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </motion.section>
          )
        })}
      </div>
      <div className="flex justify-center pt-1">
        <GlowButton onClick={() => setEditing({ day_type: day })}>
          <Plus size={16} /> Add food
        </GlowButton>
      </div>
        </>
      )}
      <EditSheet
        open={editing !== null}
        title={editing?.id ? 'Edit food' : 'Add food'}
        fields={[
          { key: 'food', label: 'Food', type: 'text' },
          { key: 'amount', label: 'Amount', type: 'number', step: '0.5' },
          { key: 'meal', label: 'Meal', type: 'select', options: [...new Set([...groups.map((g) => g.name), editing?.meal ?? ''].filter(Boolean))].concat('New meal…') },
          { key: 'new_meal', label: 'New meal name (if “New meal…”)', type: 'text', placeholder: 'Meal 9: late snack' },
          { key: 'day_type', label: 'Day type', type: 'select', options: DAY_TYPES },
          { key: 'sort_order', label: 'Order', type: 'number', step: '1' },
        ]}
        initial={{
          food: str(editing?.food),
          amount: str(editing?.amount),
          meal: editing?.meal ?? groups[0]?.name ?? 'New meal…',
          new_meal: '',
          day_type: editing?.day_type ?? day,
          sort_order: str(editing?.sort_order ?? rows.length + 1),
        }}
        onClose={() => setEditing(null)}
        onSave={async (v) => {
          const food = textOrNull(v.food)
          if (!food) throw new Error('Name the food')
          const meal = v.meal === 'New meal…' ? textOrNull(v.new_meal) : textOrNull(v.meal)
          const row = { food, amount: numOrNull(v.amount), meal, day_type: String(v.day_type), sort_order: numOrNull(v.sort_order) }
          if (editing?.id) must(await supabase.from('meal_items').update(row).eq('id', editing.id))
          else must(await supabase.from('meal_items').insert(row))
          reload()
        }}
        onDelete={
          editing?.id
            ? async () => {
                must(await supabase.from('meal_items').delete().eq('id', editing.id as number))
                reload()
              }
            : undefined
        }
      />
    </>
  )
}

function Targets({ targets, reload }: { targets: Target[]; reload: () => void }) {
  const [editing, setEditing] = useState<Target | null>(null)
  const ordered = DAY_TYPES.map((d) => targets.find((t) => t.day_type === d)).filter((t): t is Target => Boolean(t))
  return (
    <>
      <div className="space-y-3 lg:grid lg:grid-cols-3 lg:gap-3 lg:space-y-0">
        {ordered.map((t) => (
          <button key={t.day_type} type="button" onClick={() => setEditing(t)} className="card block w-full p-4 text-left">
            <div className="flex items-center justify-between">
              <p className="font-display text-lg font-bold">{t.day_type} day</p>
              <p className="font-display text-2xl font-bold text-chrome glow-text">{fmtInt(t.kcal)}<span className="ml-1 text-xs text-dim">kcal</span></p>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              {[['Protein', t.protein_g], ['Carbs', t.carbs_g], ['Fat', t.fat_g]].map(([l, v]) => (
                <div key={l as string} className="rounded-xl bg-white/5 py-2">
                  <p className="text-[11px] uppercase tracking-wider text-dim">{l}</p>
                  <p className="font-semibold">{fmtInt(v as number | null)} g</p>
                </div>
              ))}
            </div>
          </button>
        ))}
      </div>
      <p className="hidden text-center text-xs text-dim sm:block">Targets don’t recalculate from foods. Edit them here when the plan changes.</p>
      <EditSheet
        open={editing !== null}
        title={editing ? `${editing.day_type} day targets` : ''}
        fields={[
          { key: 'kcal', label: 'Calories', type: 'number', step: '1' },
          { key: 'protein_g', label: 'Protein (g)', type: 'number', step: '1' },
          { key: 'carbs_g', label: 'Carbs (g)', type: 'number', step: '1' },
          { key: 'fat_g', label: 'Fat (g)', type: 'number', step: '1' },
        ]}
        initial={{ kcal: str(editing?.kcal), protein_g: str(editing?.protein_g), carbs_g: str(editing?.carbs_g), fat_g: str(editing?.fat_g) }}
        onClose={() => setEditing(null)}
        onSave={async (v) => {
          if (!editing) return
          must(await supabase.from('targets').update({ kcal: numOrNull(v.kcal), protein_g: numOrNull(v.protein_g), carbs_g: numOrNull(v.carbs_g), fat_g: numOrNull(v.fat_g) }).eq('day_type', editing.day_type))
          reload()
        }}
      />
    </>
  )
}

function nyMinutes() {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date())
  const g = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0)
  return g('hour') * 60 + g('minute')
}

type Slot = { time: string; title?: string; detail?: string; kind: 'routine' | 'meal' | 'lift' | 'club'; meal?: { name: string; items: MealItem[] } }

/** Minutes after midnight for sorting the timeline; word times sit at their usual spot. */
function minutes(s: string) {
  const m = /(\d+):(\d+) (AM|PM)/.exec(s)
  if (m) return ((Number(m[1]) % 12) + (m[3] === 'PM' ? 12 : 0)) * 60 + Number(m[2])
  if (s.startsWith('After class')) return 15 * 60 + 15
  if (s.startsWith('After office')) return 15 * 60 + 30
  if (s.startsWith('Until')) return 15 * 60 + 45
  return 0
}

/**
 * Jerry's regular school day with the selected day type's meals slotted in, as a reference.
 * Meals fill the slots in the order they appear in the plan.
 */
function DayTimeline({ groups, dayType, split }: { groups: { name: string; items: MealItem[] }[]; dayType: DayType; split: SplitDay[] }) {
  const weekday = todayName()
  const rest = dayType === 'Rest'
  const lift = split.find((d) => d.day === weekday)?.workout ?? 'Lift'
  const meal = (i: number): Slot[] => (groups[i] ? [{ time: '', kind: 'meal', meal: groups[i] }] : [])
  const at = (time: string, slots: Slot[]) => slots.map((s) => ({ ...s, time }))
  const list: Slot[] = [
    { time: weekday === 'Thursday' ? '6:10 AM' : '6:20 AM', title: 'Wake · weigh in', detail: rest ? '30 min fasted cardio' : '30 min zone 1–2 cardio', kind: 'routine' },
    ...at('~6:55 AM', meal(0)),
    ...at('12:00 PM', meal(1)),
    ...(rest
      ? [...at('~3:30 PM', meal(2)), ...at('~6:30 PM', meal(3)), ...at('~9:45 PM', meal(4))]
      : [...at('After class', meal(2)), { time: 'Until 5:30 PM', title: 'Athletics', kind: 'routine' as const }, { time: '5:50 PM', title: lift, detail: '10 min cardio → lift → 10 min cardio', kind: 'lift' as const }, ...at('~7:00 PM', meal(3)), ...at('~9:45 PM', meal(4))]),
    { time: '8:00 PM', title: 'Study hall', detail: 'until 9:30, or until work is done', kind: 'routine' },
    { time: '10:45 PM', title: 'Lights out', detail: 'by 11:30 at the latest', kind: 'routine' },
  ]
  const slots = list.sort((a, b) => minutes(a.time) - minutes(b.time))
  // What's happening right now (New York time): the last slot that has started. Re-checked every 30 s.
  const [nowMin, setNowMin] = useState(nyMinutes)
  useEffect(() => {
    const id = setInterval(() => setNowMin(nyMinutes()), 30000)
    return () => clearInterval(id)
  }, [])
  let current = -1
  slots.forEach((s, i) => {
    if (minutes(s.time) <= nowMin) current = i
  })
  const dot: Record<Slot['kind'], string> = {
    routine: 'bg-white/30',
    meal: 'bg-chrome shadow-[0_0_10px_rgb(255_255_255_/_0.6)]',
    lift: 'bg-chrome shadow-[0_0_10px_rgb(255_255_255_/_0.6)]',
    club: 'bg-white/60',
  }
  return (
    <section className="card p-4">
      <p className="mb-3 hidden text-xs text-dim sm:block">
        {weekday} · {dayType} day · your usual times
      </p>
      <ol className="relative ml-1.5 space-y-3.5 border-l border-line pl-5">
        {slots.map((s, i) => (
          <li key={i} className={`relative transition-opacity ${current >= 0 && i < current ? 'opacity-45' : ''}`}>
            {i === current && <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 animate-ping rounded-full bg-mint/70" />}
            <span className={`absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ${i === current ? 'bg-mint shadow-[0_0_12px_rgb(159_245_208_/_0.9)]' : dot[s.kind]}`} />
            <p className={`text-[11px] font-semibold uppercase tracking-widest ${i === current ? 'text-mint' : 'text-dim'}`}>
              {s.time}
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
