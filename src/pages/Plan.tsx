import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Clock, Plus, RefreshCw, Settings2 } from 'lucide-react'
import { must, supabase } from '../lib/supabase'
import type { Food, LogRow, MealItem, MealTiming, RoutineBlock, Session, SplitDay, Target } from '../lib/supabase'
import { fmtInt, todayISO, todayName } from '../lib/format'
import { WEEK, dayTypeTrains, isTrainingDay, macrosOf, orderedTypes, resolveDay, swapsFor, timingLabel } from '../lib/plan'
import { EditSheet, GlowButton, Loading, PageTitle, Segmented, numOrNull, str, textOrNull, useData } from '../components/ui'
import { DayTimeline, MealTimingSheet, RoutineEditor } from './PlanTimeline'
import { Training } from './PlanTraining'
import { Foods } from './PlanFoods'

type Tab = 'training' | 'meals' | 'targets' | 'foods'

async function load() {
  const [split, meals, targets, today, blocks, timing, foods, sessions] = await Promise.all([
    supabase.from('training_split').select('*').order('sort_order'),
    supabase.from('meal_items').select('*').order('sort_order'),
    supabase.from('targets').select('*'),
    supabase.from('daily_log').select('*').eq('date', todayISO()),
    supabase.from('routine_blocks').select('*').order('sort_order'),
    supabase.from('meal_timing').select('*'),
    supabase.from('foods').select('*').order('name'),
    supabase.from('sessions').select('*').order('sort_order'),
  ])
  return {
    split: must<SplitDay[]>(split),
    meals: must<MealItem[]>(meals),
    targets: must<Target[]>(targets),
    today: ((today.data ?? [])[0] ?? null) as LogRow | null,
    blocks: must<RoutineBlock[]>(blocks),
    timing: must<MealTiming[]>(timing),
    foods: must<Food[]>(foods),
    sessions: must<Session[]>(sessions),
  }
}
type Data = Awaited<ReturnType<typeof load>>

export default function Plan() {
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab | null) ?? 'training'
  const { data, error, reload } = useData(load)
  if (!data) return <Loading error={error} />
  const types = orderedTypes(data.targets).map((t) => t.day_type)
  const todayType = data.split.find((d) => d.day === todayName())?.carb_day ?? types[0] ?? ''
  return (
    <div className="space-y-4">
      <PageTitle
        right={
          <Link to="/setup" className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-dim hover:text-text">
            <Settings2 size={14} /> Setup
          </Link>
        }
      >
        Plan
      </PageTitle>
      <Segmented<Tab>
        value={tab}
        onChange={(t) => setParams({ tab: t }, { replace: true })}
        options={[
          { value: 'training', label: 'Training' },
          { value: 'meals', label: 'Meals' },
          { value: 'targets', label: 'Targets' },
          { value: 'foods', label: 'Foods' },
        ]}
      />
      {tab === 'training' && <Training split={data.split} sessions={data.sessions} targets={data.targets} reload={reload} />}
      {tab === 'meals' && <Meals data={data} types={types} todayType={todayType} reload={reload} />}
      {tab === 'targets' && <Targets data={data} reload={reload} />}
      {tab === 'foods' && <Foods foods={data.foods} meals={data.meals} reload={reload} />}
    </div>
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
      <MacroRow rows={rows} />
    </section>
  )
}

function MacroRow({ rows }: { rows: { label: string; got: number | null | undefined; goal: number | null | undefined }[] }) {
  return (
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
  )
}

function Meals({ data, types, todayType, reload }: { data: Data; types: string[]; todayType: string; reload: () => void }) {
  const { meals, targets, split, today, blocks, timing, foods } = data
  const [day, setDay] = useState<string>(todayType)
  const [view, setView] = useState<'timeline' | 'meals'>('timeline')
  const [editing, setEditing] = useState<Partial<MealItem> | null>(null)
  const [when, setWhen] = useState<{ dayType: string; meal: string; timing?: MealTiming } | null>(null)
  const [routine, setRoutine] = useState(false)
  const rows = meals.filter((m) => m.day_type === day)
  const groups: { name: string; items: MealItem[] }[] = []
  for (const r of rows) {
    const name = r.meal?.trim() || 'Other'
    const g = groups.find((x) => x.name === name)
    if (g) g.items.push(r)
    else groups.push({ name, items: [r] })
  }
  const target = targets.find((t) => t.day_type === day)
  const isToday = day === todayType
  // which weekday to show the routine for: today, or the first day of the week that uses this day type
  const weekday = isToday ? todayName() : (split.find((d) => d.carb_day === day)?.day ?? todayName())
  const training = isToday ? isTrainingDay(split, weekday) : dayTypeTrains(split, day)
  const resolved = resolveDay(blocks, weekday, training)
  const workout = training ? (split.find((d) => d.day === weekday)?.workout ?? null) : null
  const total = macrosOf(rows, foods)
  const timingFor = (meal: string) => timing.find((t) => t.day_type === day && t.meal === meal)

  return (
    <>
      <Segmented<string> value={day} onChange={setDay} options={types.map((d) => ({ value: d, label: d === todayType ? `${d} •` : d }))} />
      {isToday && <Intake today={today} target={target} />}
      <section className="card px-4 py-3">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-semibold">This plan adds up to</p>
          {total.missing.length > 0 && <span className="text-xs text-dim">{total.missing.length} food{total.missing.length > 1 ? 's' : ''} missing macros</span>}
        </div>
        <MacroRow
          rows={[
            { label: 'kcal', got: total.kcal, goal: target?.kcal },
            { label: 'Protein', got: total.protein, goal: target?.protein_g },
            { label: 'Carbs', got: total.carbs, goal: target?.carbs_g },
            { label: 'Fat', got: total.fat, goal: target?.fat_g },
          ]}
        />
      </section>
      <Segmented<'timeline' | 'meals'>
        value={view}
        onChange={setView}
        options={[
          { value: 'timeline', label: 'Day timeline' },
          { value: 'meals', label: 'Meal cards' },
        ]}
      />
      {view === 'timeline' && (
        <>
          <DayTimeline groups={groups} dayType={day} day={resolved} weekday={weekday} workout={workout} timing={timing} />
          {routine ? (
            <RoutineEditor blocks={blocks} reload={reload} />
          ) : (
            <div className="flex justify-center">
              <button type="button" onClick={() => setRoutine(true)} className="inline-flex items-center gap-1.5 rounded-full border border-line px-4 py-2 text-sm font-semibold text-dim hover:text-text">
                <Clock size={15} /> Edit my routine
              </button>
            </div>
          )}
        </>
      )}
      {view === 'meals' && (
        <>
          <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0">
            {groups.map((g, i) => {
              const [title, sub] = g.name.includes(':') ? [g.name.slice(0, g.name.indexOf(':')), g.name.slice(g.name.indexOf(':') + 1).trim()] : [g.name, '']
              const m = macrosOf(g.items, foods)
              const t = timingFor(g.name)
              return (
                <motion.section key={g.name} className="card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                  <div className="flex items-center gap-3 border-b border-line px-4 py-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/25 text-xs font-bold text-dim">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{title}</p>
                      {sub && <p className="text-xs text-dim">{sub}</p>}
                      <button type="button" onClick={() => setWhen({ dayType: day, meal: g.name, timing: t })} className="mt-0.5 inline-flex items-center gap-1 text-xs text-mint">
                        <Clock size={11} /> {t ? timingLabel(t.anchor, t.offset_min, t.clock) : 'Set a time'}
                      </button>
                    </div>
                    <span className="shrink-0 text-right text-xs tabular-nums text-dim">
                      <span className="block font-semibold text-text">{fmtInt(m.kcal)} kcal</span>
                      {fmtInt(m.protein)}P
                    </span>
                  </div>
                  <ul className="divide-y divide-line">
                    {g.items.map((it) => {
                      const swaps = swapsFor(it.food, foods)
                      return (
                        <li key={it.id}>
                          <button type="button" onClick={() => setEditing(it)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-white/5 [li:last-child>&]:rounded-b-[20px]">
                            <span className="min-w-0">
                              <span className="block">{it.food}</span>
                              {swaps.length > 0 && <span className="block truncate text-xs text-dim">Swap: {swaps.slice(0, 3).map((s) => s.split(' (')[0]).join(', ')}</span>}
                            </span>
                            <span className="shrink-0 rounded-full bg-white/5 px-2.5 py-0.5 text-xs font-semibold tabular-nums">{it.amount === null ? '—' : Number(it.amount)}</span>
                          </button>
                        </li>
                      )
                    })}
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
          { key: 'food', label: 'Food', type: 'select', options: [...new Set([...foods.map((f) => f.name), editing?.food ?? ''].filter(Boolean))].concat('New food…') },
          { key: 'new_food', label: 'New food name (if “New food…”)', type: 'text', placeholder: 'Greek yogurt' },
          { key: 'amount', label: 'Amount', type: 'number', step: '0.5' },
          { key: 'meal', label: 'Meal', type: 'select', options: [...new Set([...groups.map((g) => g.name), editing?.meal ?? ''].filter(Boolean))].concat('New meal…') },
          { key: 'new_meal', label: 'New meal name (if “New meal…”)', type: 'text', placeholder: 'Meal 6: late snack' },
          { key: 'day_type', label: 'Day type', type: 'select', options: types },
          { key: 'sort_order', label: 'Order', type: 'number', step: '1' },
        ]}
        initial={{
          food: editing?.food ?? foods[0]?.name ?? 'New food…',
          new_food: '',
          amount: str(editing?.amount),
          meal: editing?.meal ?? groups[0]?.name ?? 'New meal…',
          new_meal: '',
          day_type: editing?.day_type ?? day,
          sort_order: str(editing?.sort_order ?? rows.length + 1),
        }}
        onClose={() => setEditing(null)}
        onSave={async (v) => {
          const food = v.food === 'New food…' ? textOrNull(v.new_food) : textOrNull(v.food)
          if (!food) throw new Error('Name the food')
          const meal = v.meal === 'New meal…' ? textOrNull(v.new_meal) : textOrNull(v.meal)
          // new foods join the library (macros can be added on the Foods tab)
          if (!foods.some((f) => f.name.toLowerCase() === food.toLowerCase())) must(await supabase.from('foods').insert({ name: food }))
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
      <MealTimingSheet target={when} onClose={() => setWhen(null)} reload={reload} />
    </>
  )
}

/** Day types: name them whatever you like, each with its own targets. */
function Targets({ data, reload }: { data: Data; reload: () => void }) {
  const { targets, split } = data
  const [editing, setEditing] = useState<Partial<Target> | null>(null)
  const ordered = orderedTypes(targets)
  const usedOn = (t: string) => split.filter((d) => d.carb_day === t).map((d) => d.day.slice(0, 3))
  return (
    <>
      <div className="space-y-3 lg:grid lg:grid-cols-3 lg:gap-3 lg:space-y-0">
        {ordered.map((t) => (
          <button key={t.day_type} type="button" onClick={() => setEditing(t)} className="card block w-full p-4 text-left">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-display text-lg font-bold">{t.day_type} day</p>
                <p className="text-xs text-dim">{usedOn(t.day_type).join(' · ') || 'Not on your week yet'}</p>
              </div>
              <p className="font-display text-2xl font-bold text-chrome glow-text">
                {fmtInt(t.kcal)}
                <span className="ml-1 text-xs text-dim">kcal</span>
              </p>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              {[
                ['Protein', t.protein_g],
                ['Carbs', t.carbs_g],
                ['Fat', t.fat_g],
              ].map(([l, v]) => (
                <div key={l as string} className="rounded-xl bg-white/5 py-2">
                  <p className="text-[11px] uppercase tracking-wider text-dim">{l}</p>
                  <p className="font-semibold">{fmtInt(v as number | null)} g</p>
                </div>
              ))}
            </div>
          </button>
        ))}
      </div>
      <div className="flex justify-center pt-1">
        <GlowButton onClick={() => setEditing({})}>
          <Plus size={16} /> Add day type
        </GlowButton>
      </div>
      <p className="hidden text-center text-xs text-dim sm:block">Pick which day type each weekday uses on the Training tab.</p>
      <EditSheet
        open={editing !== null}
        title={editing?.day_type ? `${editing.day_type} day` : 'New day type'}
        fields={[
          { key: 'name', label: 'Name', type: 'text', placeholder: 'Training' },
          { key: 'kcal', label: 'Calories', type: 'number', step: '1' },
          { key: 'protein_g', label: 'Protein (g)', type: 'number', step: '1' },
          { key: 'carbs_g', label: 'Carbs (g)', type: 'number', step: '1' },
          { key: 'fat_g', label: 'Fat (g)', type: 'number', step: '1' },
          { key: 'sort_order', label: 'Order', type: 'number', step: '1' },
        ]}
        initial={{
          name: str(editing?.day_type),
          kcal: str(editing?.kcal),
          protein_g: str(editing?.protein_g),
          carbs_g: str(editing?.carbs_g),
          fat_g: str(editing?.fat_g),
          sort_order: str(editing?.sort_order ?? ordered.length + 1),
        }}
        onClose={() => setEditing(null)}
        onSave={async (v) => {
          const name = textOrNull(v.name)
          if (!name) throw new Error('Name the day type')
          const nums = { kcal: numOrNull(v.kcal), protein_g: numOrNull(v.protein_g), carbs_g: numOrNull(v.carbs_g), fat_g: numOrNull(v.fat_g), sort_order: numOrNull(v.sort_order) }
          const old = editing?.day_type
          if (old) {
            if (name !== old && targets.some((t) => t.day_type === name)) throw new Error('That name is taken')
            must(await supabase.from('targets').update({ day_type: name, ...nums }).eq('day_type', old))
            if (name !== old) {
              // rename everywhere the day type is used
              must(await supabase.from('meal_items').update({ day_type: name }).eq('day_type', old))
              must(await supabase.from('meal_timing').update({ day_type: name }).eq('day_type', old))
              must(await supabase.from('training_split').update({ carb_day: name }).eq('carb_day', old))
            }
          } else {
            if (targets.some((t) => t.day_type === name)) throw new Error('That name is taken')
            must(await supabase.from('targets').insert({ day_type: name, ...nums }))
          }
          reload()
        }}
        onDelete={
          editing?.day_type
            ? async () => {
                const t = editing.day_type as string
                if (split.some((d) => d.carb_day === t)) throw new Error(`Still used on ${usedOn(t).join(', ')}. Change those days on the Training tab first.`)
                must(await supabase.from('meal_items').delete().eq('day_type', t))
                must(await supabase.from('meal_timing').delete().eq('day_type', t))
                must(await supabase.from('targets').delete().eq('day_type', t))
                reload()
              }
            : undefined
        }
      />
    </>
  )
}

export { WEEK }
