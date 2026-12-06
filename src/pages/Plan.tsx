import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Check, Plus } from 'lucide-react'
import { must, supabase } from '../lib/supabase'
import type { DayType, MealItem, SplitDay, Target } from '../lib/supabase'
import { fmtInt, todayISO, todayName } from '../lib/format'
import { EditSheet, GlowButton, Loading, PageTitle, Pill, Segmented, numOrNull, str, textOrNull, useData } from '../components/ui'

type Tab = 'training' | 'meals' | 'targets'
const DAY_TYPES: DayType[] = ['High', 'Medium', 'Rest']

async function load() {
  const [split, meals, targets] = await Promise.all([
    supabase.from('training_split').select('*').order('sort_order'),
    supabase.from('meal_items').select('*').order('sort_order'),
    supabase.from('targets').select('*'),
  ])
  return { split: must<SplitDay[]>(split), meals: must<MealItem[]>(meals), targets: must<Target[]>(targets) }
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
      {tab === 'meals' && <Meals meals={data.meals} targets={data.targets} todayCarb={todayCarb} reload={reload} />}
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
              {d.carb_day && <Pill tone={d.carb_day === 'High' ? 'good' : 'quiet'}>{d.carb_day}</Pill>}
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

/** Which meals are checked off today, kept on this phone only. */
function useEaten() {
  const key = `eaten-${todayISO()}`
  const [eaten, setEaten] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? '[]') as string[]
    } catch {
      return []
    }
  })
  useEffect(() => {
    try {
      // Yesterday's check-offs are no longer needed
      Object.keys(localStorage)
        .filter((k) => k.startsWith('eaten-') && k !== key)
        .forEach((k) => localStorage.removeItem(k))
      localStorage.setItem(key, JSON.stringify(eaten))
    } catch {
      /* private mode */
    }
  }, [key, eaten])
  return [eaten, setEaten] as const
}

function Meals({ meals, targets, todayCarb, reload }: { meals: MealItem[]; targets: Target[]; todayCarb: DayType; reload: () => void }) {
  const [day, setDay] = useState<DayType>(todayCarb)
  const [editing, setEditing] = useState<Partial<MealItem> | null>(null)
  const [eaten, setEaten] = useEaten()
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
  const done = groups.filter((g) => eaten.includes(`${day}|${g.name}`)).length

  return (
    <>
      <Segmented<DayType> value={day} onChange={setDay} options={DAY_TYPES.map((d) => ({ value: d, label: d === todayCarb ? `${d} · today` : d }))} />
      <div className="flex items-center justify-between text-sm text-dim">
        <span>{fmtInt(target?.kcal)} kcal · {fmtInt(target?.protein_g)}P · {fmtInt(target?.carbs_g)}C · {fmtInt(target?.fat_g)}F</span>
        {isToday && <span className="font-semibold text-mint">{done}/{groups.length} eaten</span>}
      </div>
      <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0">
        {groups.map((g, i) => {
          const [title, sub] = g.name.includes(':') ? [g.name.slice(0, g.name.indexOf(':')), g.name.slice(g.name.indexOf(':') + 1).trim()] : [g.name, '']
          const key = `${day}|${g.name}`
          const ate = eaten.includes(key)
          return (
            <motion.section key={g.name} className={`card overflow-hidden ${ate ? 'opacity-60' : ''}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: ate ? 0.6 : 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <div className="flex items-center gap-3 border-b border-line px-4 py-3">
                <button
                  type="button"
                  aria-label={ate ? 'Mark not eaten' : 'Mark eaten'}
                  onClick={() => setEaten(ate ? eaten.filter((k) => k !== key) : [...eaten, key])}
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${ate ? 'glow-btn bg-mint text-mint-ink' : 'border border-white/25 text-dim'}`}
                >
                  {ate ? <Check size={15} /> : i + 1}
                </button>
                <div className="min-w-0">
                  <p className="font-semibold">{title}</p>
                  {sub && <p className="text-xs text-dim">{sub}</p>}
                </div>
              </div>
              <ul className="divide-y divide-line">
                {g.items.map((m) => (
                  <li key={m.id}>
                    <button type="button" onClick={() => setEditing(m)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-white/5">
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
      <p className="text-center text-xs text-dim">Targets don’t recalculate from foods. Edit them here when the plan changes.</p>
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
