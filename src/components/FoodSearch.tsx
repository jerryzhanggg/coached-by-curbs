import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Barcode, ChevronLeft, Search, X } from 'lucide-react'
import { must, supabase } from '../lib/supabase'
import type { Food } from '../lib/supabase'
import { fmtInt } from '../lib/format'
import { FieldInput, GlowButton } from './ui'

type Hit = {
  source: 'USDA' | 'Open Food Facts'
  id: string
  name: string
  brand: string | null
  per100: { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null }
  serving: { grams: number; label: string } | null
}

async function lookup(body: Record<string, unknown>): Promise<Hit[]> {
  const { data, error } = await supabase.functions.invoke('food-search', { body })
  if (error) throw new Error(error.message)
  if (data?.error) throw new Error(data.error)
  return (data?.results ?? []) as Hit[]
}

const per = (v: number | null, grams: number) => (v === null ? null : Math.round((v / 100) * grams * 1000) / 1000)

/** Search USDA by name or Open Food Facts by barcode, then save the pick to your food library. */
export function FoodSearch({ open, foods, onClose, onSaved }: { open: boolean; foods: Food[]; onClose: () => void; onSaved: () => void }) {
  const [mode, setMode] = useState<'search' | 'barcode'>('search')
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Hit[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [pick, setPick] = useState<Hit | null>(null)
  const [form, setForm] = useState<Record<string, string | boolean>>({})

  async function go() {
    setErr(null)
    setBusy(true)
    try {
      setHits(await lookup(mode === 'barcode' ? { action: 'barcode', code: q } : { q }))
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Lookup failed')
    } finally {
      setBusy(false)
    }
  }

  function choose(h: Hit) {
    setPick(h)
    const name = h.brand && h.source !== 'USDA' ? `${h.name} (${h.brand})` : h.name
    setForm({ name, unit: h.serving ? `Per serving: ${h.serving.label}` : 'Per gram', group: '' })
  }

  async function save() {
    if (!pick) return
    const name = String(form.name ?? '').trim()
    if (!name) return setErr('Name the food')
    if (foods.some((f) => f.name.toLowerCase() === name.toLowerCase())) return setErr('You already have a food with that name')
    const serving = String(form.unit).startsWith('Per serving') && pick.serving
    const grams = serving ? pick.serving!.grams : 1
    setBusy(true)
    try {
      must(
        await supabase.from('foods').insert({
          name,
          unit: serving ? 'serving' : 'g',
          kcal: per(pick.per100.kcal, grams),
          protein_g: per(pick.per100.protein, grams),
          carbs_g: per(pick.per100.carbs, grams),
          fat_g: per(pick.per100.fat, grams),
          swap_group: String(form.group ?? '').trim() || null,
          source: `${pick.source} ${pick.id}`,
        }),
      )
      onSaved()
      setPick(null)
      setErr(null)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  const close = () => {
    setPick(null)
    setErr(null)
    onClose()
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="fixed inset-0 z-40 bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close} />
          <div className="pointer-events-none fixed inset-0 z-50 flex items-end justify-center lg:items-center">
            <motion.div
              className="pb-safe pointer-events-auto flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-3xl border-t border-white/20 bg-panel lg:rounded-3xl lg:border"
              initial={{ y: '100%', opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: '100%', opacity: 0 }}
              transition={{ type: 'spring', damping: 30, stiffness: 320 }}
            >
              <div className="flex items-center justify-between px-5 pt-5">
                <h2 className="font-display flex items-center gap-2 text-lg font-bold">
                  {pick && (
                    <button type="button" onClick={() => setPick(null)} aria-label="Back to results" className="-ml-1 rounded-full p-1 text-dim">
                      <ChevronLeft size={20} />
                    </button>
                  )}
                  {pick ? 'Add to your foods' : 'Find a food'}
                </h2>
                <button type="button" onClick={close} aria-label="Close" className="rounded-full p-1.5 text-dim hover:bg-white/5">
                  <X size={20} />
                </button>
              </div>

              {!pick ? (
                <>
                  <div className="space-y-3 px-5 pt-3">
                    <div className="flex gap-2">
                      {(['search', 'barcode'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            setMode(m)
                            setHits(null)
                            setQ('')
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${m === mode ? 'chrome-fill text-chrome-ink' : 'border border-line text-dim'}`}
                        >
                          {m === 'search' ? <Search size={13} /> : <Barcode size={13} />}
                          {m === 'search' ? 'By name' : 'By barcode'}
                        </button>
                      ))}
                    </div>
                    <form
                      className="flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault()
                        void go()
                      }}
                    >
                      <input
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        inputMode={mode === 'barcode' ? 'numeric' : 'text'}
                        placeholder={mode === 'barcode' ? 'Numbers under the barcode' : 'greek yogurt, white rice…'}
                        className="min-w-0 flex-1 rounded-xl border border-line bg-ink/70 px-3 py-2.5 outline-none focus:border-white/50"
                      />
                      <GlowButton type="submit" disabled={busy || q.trim().length < 2}>
                        {busy ? '…' : 'Go'}
                      </GlowButton>
                    </form>
                    {err && <p className="text-sm text-bad">{err}</p>}
                  </div>
                  <ul className="mt-2 flex-1 divide-y divide-line overflow-y-auto px-5">
                    {hits?.length === 0 && <li className="py-4 text-sm text-dim">Nothing found. Try a simpler name.</li>}
                    {hits?.map((h) => (
                      <li key={`${h.source}${h.id}`}>
                        <button type="button" onClick={() => choose(h)} className="flex w-full items-center justify-between gap-3 py-3 text-left">
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold">{h.name}</span>
                            <span className="block truncate text-xs text-dim">{[h.brand, h.serving?.label].filter(Boolean).join(' · ') || h.source}</span>
                          </span>
                          <span className="shrink-0 text-right text-xs tabular-nums text-dim">
                            <span className="block font-semibold text-text">{fmtInt(h.per100.kcal)} kcal</span>
                            per 100 g
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="px-5 pb-4 pt-2 text-[10px] text-dim/70">Food data: USDA FoodData Central · barcodes © Open Food Facts contributors (ODbL)</p>
                </>
              ) : (
                <div className="space-y-3 overflow-y-auto px-5 pb-6 pt-3">
                  <div className="rounded-2xl border border-line bg-white/5 p-3 text-sm">
                    <p className="font-semibold">{pick.name}</p>
                    <p className="text-xs text-dim">
                      Per 100 g: {fmtInt(pick.per100.kcal)} kcal · {pick.per100.protein ?? '—'}P · {pick.per100.carbs ?? '—'}C · {pick.per100.fat ?? '—'}F
                    </p>
                  </div>
                  <FieldInput field={{ key: 'name', label: 'Name in your foods', type: 'text' }} value={form.name} onChange={(v) => setForm((f) => ({ ...f, name: v }))} />
                  <FieldInput
                    field={{ key: 'unit', label: 'How you measure it in meals', type: 'select', options: ['Per gram', ...(pick.serving ? [`Per serving: ${pick.serving.label}`] : [])] }}
                    value={form.unit}
                    onChange={(v) => setForm((f) => ({ ...f, unit: v }))}
                  />
                  <FieldInput
                    field={{ key: 'group', label: 'Swap group (optional)', type: 'text', placeholder: [...new Set(foods.map((f) => f.swap_group).filter(Boolean))][0] ?? 'Lean protein' }}
                    value={form.group}
                    onChange={(v) => setForm((f) => ({ ...f, group: v }))}
                  />
                  <p className="text-xs text-dim">{String(form.unit).startsWith('Per gram') ? 'In meals, the amount is grams (e.g. 150 = 150 g).' : 'In meals, the amount is servings (e.g. 1.5 = one and a half servings).'}</p>
                  {err && <p className="text-sm text-bad">{err}</p>}
                  <div className="flex justify-center pt-1">
                    <GlowButton onClick={() => void save()} disabled={busy}>
                      {busy ? 'Saving…' : 'Add food'}
                    </GlowButton>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  )
}
