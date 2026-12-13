import { useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { FoodSearch } from '../components/FoodSearch'
import { must, supabase } from '../lib/supabase'
import type { Food, MealItem } from '../lib/supabase'
import { fmt, fmtInt } from '../lib/format'

/** Small numbers keep their decimals (macros per gram), big ones don't. */
const small = (v: number | null) => {
  const n = Number(v ?? 0)
  return n === 0 ? '0' : n < 1 ? fmt(n, 2) : n < 10 ? fmt(n, 1) : fmtInt(n)
}
import { EditSheet, GlowButton, numOrNull, str, textOrNull } from '../components/ui'

/** Food library: macros per 1 of the amount you use in meals (per gram, per banana…), grouped into swap groups. */
export function Foods({ foods, meals, reload }: { foods: Food[]; meals: MealItem[]; reload: () => void }) {
  const [editing, setEditing] = useState<Partial<Food> | null>(null)
  const [searching, setSearching] = useState(false)
  const groups = [...new Set(foods.map((f) => f.swap_group ?? 'No swap group'))].sort((a, b) => (a === 'No swap group' ? 1 : b === 'No swap group' ? -1 : a.localeCompare(b)))
  const missing = foods.filter((f) => f.kcal === null)
  const groupNames = [...new Set(foods.map((f) => f.swap_group).filter((g): g is string => Boolean(g)))]

  return (
    <>
      {missing.length > 0 && (
        <p className="rounded-2xl border border-line bg-white/5 px-4 py-3 text-sm text-dim">
          Add macros for <span className="font-semibold text-text">{missing.map((f) => f.name).join(', ')}</span> so your meal totals are complete. They’re on the nutrition label.
        </p>
      )}
      <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0">
        {groups.map((g) => (
          <section key={g} className="card">
            <p className="border-b border-line px-4 py-2.5 text-xs font-semibold uppercase tracking-widest text-dim">{g}</p>
            <ul className="divide-y divide-line">
              {foods
                .filter((f) => (f.swap_group ?? 'No swap group') === g)
                .map((f) => (
                  <li key={f.id}>
                    <button type="button" onClick={() => setEditing(f)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-white/5">
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{f.name}</span>
                        <span className="text-xs text-dim">per {f.unit ?? 'serving'}</span>
                      </span>
                      <span className="shrink-0 text-right text-xs tabular-nums text-dim">
                        {f.kcal === null ? (
                          <span className="text-mint">Add macros</span>
                        ) : (
                          <>
                            <span className="block font-semibold text-text">{small(f.kcal)} kcal</span>
                            {small(f.protein_g)}P · {small(f.carbs_g)}C · {small(f.fat_g)}F
                          </>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="flex justify-center gap-2 pt-1">
        <GlowButton onClick={() => setSearching(true)}>
          <Search size={16} /> Find a food
        </GlowButton>
        <button type="button" onClick={() => setEditing({})} className="inline-flex items-center gap-1.5 rounded-full border border-line px-4 py-2 text-sm font-semibold text-dim hover:text-text">
          <Plus size={15} /> Add by hand
        </button>
      </div>
      <FoodSearch open={searching} foods={foods} onClose={() => setSearching(false)} onSaved={() => { setSearching(false); reload() }} />
      <p className="hidden text-center text-xs text-dim sm:block">Foods in the same swap group show up as swap options on your meal cards.</p>

      <EditSheet
        open={editing !== null}
        title={editing?.id ? editing.name ?? 'Food' : 'Add food'}
        fields={[
          { key: 'name', label: 'Name', type: 'text', placeholder: 'Greek yogurt (nonfat)' },
          { key: 'unit', label: 'Amount unit (what 1 means)', type: 'text', placeholder: 'g, each, cup, scoop' },
          { key: 'kcal', label: 'Calories per 1', type: 'number', step: '0.01' },
          { key: 'protein_g', label: 'Protein (g) per 1', type: 'number', step: '0.01' },
          { key: 'carbs_g', label: 'Carbs (g) per 1', type: 'number', step: '0.01' },
          { key: 'fat_g', label: 'Fat (g) per 1', type: 'number', step: '0.01' },
          { key: 'swap_group', label: 'Swap group', type: 'text', placeholder: groupNames[0] ?? 'Lean protein' },
        ]}
        initial={{
          name: str(editing?.name),
          unit: str(editing?.unit),
          kcal: str(editing?.kcal),
          protein_g: str(editing?.protein_g),
          carbs_g: str(editing?.carbs_g),
          fat_g: str(editing?.fat_g),
          swap_group: str(editing?.swap_group),
        }}
        onClose={() => setEditing(null)}
        onSave={async (v) => {
          const name = textOrNull(v.name)
          if (!name) throw new Error('Name the food')
          const row = {
            name,
            unit: textOrNull(v.unit),
            kcal: numOrNull(v.kcal),
            protein_g: numOrNull(v.protein_g),
            carbs_g: numOrNull(v.carbs_g),
            fat_g: numOrNull(v.fat_g),
            swap_group: textOrNull(v.swap_group),
          }
          if (editing?.id) {
            must(await supabase.from('foods').update(row).eq('id', editing.id))
            // a rename carries over to the meal plan
            if (editing.name && editing.name !== name) must(await supabase.from('meal_items').update({ food: name }).eq('food', editing.name))
          } else must(await supabase.from('foods').insert(row))
          reload()
        }}
        onDelete={
          editing?.id
            ? async () => {
                if (meals.some((m) => m.food === editing.name)) throw new Error('This food is still in your meal plan. Remove it from meals first.')
                must(await supabase.from('foods').delete().eq('id', editing.id as number))
                reload()
              }
            : undefined
        }
      />
    </>
  )
}
