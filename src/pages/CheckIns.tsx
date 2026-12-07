import { chrome } from '../lib/sound'
import { celebrate } from '../components/Flair'
import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Camera, ImagePlus, Trash2 } from 'lucide-react'
import { must, supabase } from '../lib/supabase'
import type { LogRow } from '../lib/supabase'
import { MARGIN, masses, navyBodyFat } from '../lib/bodyfat'
import { fmt, fmtSigned, niceDate, todayISO, todayName } from '../lib/format'
import { GlowButton, Pill, Segmented, useData } from '../components/ui'

type Angle = 'front' | 'back' | 'side'
const ANGLES: Angle[] = ['front', 'back', 'side']
const BUCKET = 'progress-photos'

export type CheckIn = {
  id: number
  date: string
  weight_lb: number | null
  waist_in: number | null
  neck_in: number | null
  height_in: number
  manual_bf: number | null
  front_path: string | null
  back_path: string | null
  side_path: string | null
}

const num = (v: number | string | null | undefined) => (v === null || v === undefined || v === '' ? null : Number(v))

/** The body-fat number to show: the Navy estimate, or your own reading if there's no tape data. */
function bodyFat(c: CheckIn) {
  const navy = navyBodyFat(num(c.waist_in), num(c.neck_in), num(c.height_in))
  return { value: navy ?? num(c.manual_bf), navy: navy !== null }
}

/** Shrinks a photo to at most 1400px on its long side as a JPEG, so uploads are quick on cell data. */
async function compress(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image()
      i.onload = () => res(i)
      i.onerror = rej
      i.src = url
    })
    const scale = Math.min(1, 1400 / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * scale)
    c.height = Math.round(img.height * scale)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not read that photo'))), 'image/jpeg', 0.84))
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** The Thursday this week (or today, if it is Thursday), as YYYY-MM-DD. */
function thisThursday() {
  const d = new Date(`${todayISO()}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + ((4 - d.getUTCDay() + 7) % 7))
  return d.toISOString().slice(0, 10)
}

/** This coming Thursday plus the 12 before it, newest first. */
function thursdays() {
  const out: string[] = []
  const d = new Date(`${thisThursday()}T12:00:00Z`)
  for (let i = 0; i < 13; i++) {
    out.push(d.toISOString().slice(0, 10))
    d.setUTCDate(d.getUTCDate() - 7)
  }
  return out
}

async function load() {
  const [checkins, logs] = await Promise.all([
    supabase.from('checkins').select('*').order('date', { ascending: false }),
    supabase.from('daily_log').select('date, weight_lb, waist_in').order('date', { ascending: false }).limit(60),
  ])
  return { checkins: must<CheckIn[]>(checkins), logs: must<Pick<LogRow, 'date' | 'weight_lb' | 'waist_in'>[]>(logs) }
}

/** Signed links for every stored photo, refreshed whenever the list changes. */
function usePhotoUrls(checkins: CheckIn[] | undefined) {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const paths = useMemo(() => (checkins ?? []).flatMap((c) => [c.front_path, c.back_path, c.side_path]).filter((p): p is string => Boolean(p)), [checkins])
  useEffect(() => {
    if (paths.length === 0) return
    supabase.storage
      .from(BUCKET)
      .createSignedUrls(paths, 60 * 60)
      .then(({ data }) => {
        const map: Record<string, string> = {}
        data?.forEach((d) => {
          if (d.path && d.signedUrl) map[d.path] = d.signedUrl
        })
        setUrls(map)
      })
  }, [paths])
  return urls
}

export default function CheckIns() {
  const { data, reload } = useData(load)
  const urls = usePhotoUrls(data?.checkins)
  const [sheetDate, setSheetDate] = useState<string | null>(null)
  const [compareA, setCompareA] = useState<number | null>(null)
  const [compareB, setCompareB] = useState<number | null>(null)

  if (!data) return null
  const list = data.checkins
  const thursday = thisThursday()
  const hasThisWeek = list.some((c) => c.date === thursday)
  const isThursday = todayName() === 'Thursday'
  const newest = list[0]
  const a = list.find((c) => c.id === compareA) ?? list[1] ?? null
  const b = list.find((c) => c.id === compareB) ?? list[0] ?? null

  return (
    <section className="space-y-3">
      <div className={`card p-4 ${isThursday && !hasThisWeek ? 'card-hot' : ''}`}>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-widest text-dim">Check-in</p>
            <p className="font-semibold">
              {hasThisWeek ? 'Done for this week ✓' : isThursday ? "It's check-in day 📸" : `Next: ${niceDate(thursday, true).replace(/^(\w{3})\w*/, '$1')}`}
            </p>
            {newest && (
              <BfLine c={newest} />
            )}
          </div>
          <GlowButton onClick={() => setSheetDate(thursday)}>
            <Camera size={16} /> {hasThisWeek ? 'Edit' : 'Log'}
          </GlowButton>
        </div>
        <button type="button" onClick={() => setSheetDate(thursdays()[1])} className="mt-2 text-xs font-semibold text-dim underline-offset-4 hover:text-text hover:underline">
          + Log a past week
        </button>
      </div>

      {list.length >= 2 && a && b && (
        <Compare
          list={list}
          a={a}
          b={b}
          urls={urls}
          onPick={(which, id) => (which === 'a' ? setCompareA(id) : setCompareB(id))}
        />
      )}
      {list.length === 1 && <p className="text-center text-xs text-dim">Next Thursday's check-in unlocks the side-by-side compare.</p>}

      <AnimatePresence>
        {sheetDate && (
          <CheckInSheet
            key={sheetDate}
            existing={list.find((c) => c.date === sheetDate) ?? null}
            date={sheetDate}
            onDate={setSheetDate}
            done={list.map((c) => c.date)}
            previous={list.find((c) => c.date < sheetDate) ?? list.find((c) => c.date !== sheetDate) ?? null}
            logs={data.logs}
            urls={urls}
            onClose={() => setSheetDate(null)}
            onSaved={() => {
              chrome.win()
              celebrate('Check-in saved', true)
              setSheetDate(null)
              reload()
            }}
          />
        )}
      </AnimatePresence>
    </section>
  )
}

function BfLine({ c }: { c: CheckIn }) {
  const { value, navy } = bodyFat(c)
  const m = masses(num(c.weight_lb), value)
  if (value === null) return <p className="text-xs text-dim">Add your neck measurement for a body-fat estimate</p>
  return (
    <p className="text-sm text-dim">
      <span className="font-semibold text-mint">
        {fmt(Math.max(0, value - MARGIN), 0)}–{fmt(value + MARGIN, 0)}%
      </span>{' '}
      BF{navy ? '' : ' (yours)'}
      {m && <span className="hidden sm:inline">{` · ${fmt(m.lean)} lb lean · ${fmt(m.fat)} lb fat`}</span>}
    </p>
  )
}

function Compare({ list, a, b, urls, onPick }: { list: CheckIn[]; a: CheckIn; b: CheckIn; urls: Record<string, string>; onPick: (which: 'a' | 'b', id: number) => void }) {
  const [angle, setAngle] = useState<Angle>('front')
  const [split, setSplit] = useState(50)
  const pa = a[`${angle}_path`]
  const pb = b[`${angle}_path`]
  const bfA = bodyFat(a).value
  const bfB = bodyFat(b).value
  const mA = masses(num(a.weight_lb), bfA)
  const mB = masses(num(b.weight_lb), bfB)
  const diff = (x: number | null | undefined, y: number | null | undefined, d = 1, unit = '') => (x != null && y != null ? `${fmtSigned(y - x, d)}${unit}` : '—')
  const select = 'rounded-xl border border-line bg-ink/70 px-2 py-1.5 text-sm outline-none'

  return (
    <div className="card space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-dim">Compare</p>
        <div className="flex items-center gap-2 text-sm">
          <select className={select} value={a.id} onChange={(e) => onPick('a', Number(e.target.value))}>
            {list.map((c) => (
              <option key={c.id} value={c.id}>
                {niceDate(c.date)}
              </option>
            ))}
          </select>
          <span className="text-dim">→</span>
          <select className={select} value={b.id} onChange={(e) => onPick('b', Number(e.target.value))}>
            {list.map((c) => (
              <option key={c.id} value={c.id}>
                {niceDate(c.date)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <Segmented<Angle> value={angle} onChange={setAngle} options={ANGLES.map((x) => ({ value: x, label: x[0].toUpperCase() + x.slice(1) }))} />
      <div className="relative aspect-[3/4] w-full select-none overflow-hidden rounded-2xl border border-line bg-ink">
        {pa && urls[pa] ? <img src={urls[pa]} alt={`${angle} ${a.date}`} className="absolute inset-0 h-full w-full object-cover" draggable={false} /> : <Missing label={niceDate(a.date)} />}
        <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${split}%)` }}>
          {pb && urls[pb] ? <img src={urls[pb]} alt={`${angle} ${b.date}`} className="absolute inset-0 h-full w-full object-cover" draggable={false} /> : <Missing label={niceDate(b.date)} right />}
        </div>
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_12px_rgb(255_255_255_/_0.8)]" style={{ left: `${split}%` }} />
        <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-xs">{niceDate(a.date)}</span>
        <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-xs">{niceDate(b.date)}</span>
        <input aria-label="Slide to compare" type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))} className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0" />
      </div>
      <div className="grid grid-cols-4 gap-2 text-center text-sm">
        {[
          ['Weight', diff(num(a.weight_lb), num(b.weight_lb), 1, ' lb')],
          ['Waist', diff(num(a.waist_in), num(b.waist_in), 2, '"')],
          ['Body fat', diff(bfA, bfB, 1, '%')],
          ['Lean', diff(mA?.lean, mB?.lean, 1, ' lb')],
        ].map(([l, v]) => (
          <div key={l} className="rounded-xl bg-white/5 py-2">
            <p className="text-[11px] uppercase tracking-wider text-dim">{l}</p>
            <p className="font-semibold tabular-nums">{v}</p>
          </div>
        ))}
      </div>
    </div>
  )
}

function Missing({ label, right = false }: { label: string; right?: boolean }) {
  return <div className={`absolute inset-0 flex items-center px-4 text-xs text-dim ${right ? 'justify-end text-right' : 'justify-start'}`}>No {label} photo</div>
}

function CheckInSheet({
  existing,
  date,
  onDate,
  done,
  previous,
  logs,
  urls,
  onClose,
  onSaved,
}: {
  existing: CheckIn | null
  date: string
  onDate: (d: string) => void
  done: string[]
  previous: CheckIn | null
  logs: Pick<LogRow, 'date' | 'weight_lb' | 'waist_in'>[]
  urls: Record<string, string>
  onClose: () => void
  onSaved: () => void
}) {
  const logFor = (d: string) => logs.find((l) => l.date === d)
  const recentWaist = logs.find((l) => l.waist_in !== null)?.waist_in ?? null
  const [form, setForm] = useState({
    weight: String(existing?.weight_lb ?? logFor(date)?.weight_lb ?? logFor(todayISO())?.weight_lb ?? ''),
    waist: String(existing?.waist_in ?? logFor(date)?.waist_in ?? recentWaist ?? ''),
    neck: String(existing?.neck_in ?? previous?.neck_in ?? ''),
    height: String(existing?.height_in ?? previous?.height_in ?? 68.1),
    manual: String(existing?.manual_bf ?? ''),
  })
  const [files, setFiles] = useState<Partial<Record<Angle, File>>>({})
  const [previews, setPreviews] = useState<Partial<Record<Angle, string>>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const bf = navyBodyFat(num(form.waist), num(form.neck), num(form.height)) ?? num(form.manual)
  const m = masses(num(form.weight), bf)

  function pick(angle: Angle, f: File | undefined) {
    if (!f) return
    setFiles((p) => ({ ...p, [angle]: f }))
    setPreviews((p) => ({ ...p, [angle]: URL.createObjectURL(f) }))
  }

  async function save() {
    setBusy(true)
    setErr(null)
    try {
      const paths: Partial<Record<`${Angle}_path`, string>> = {}
      for (const angle of ANGLES) {
        const f = files[angle]
        if (!f) continue
        const blob = await compress(f)
        const path = `${date}/${angle}-${Date.now()}.jpg`
        const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: true })
        if (error) throw new Error(error.message)
        const old = existing?.[`${angle}_path`]
        if (old) await supabase.storage.from(BUCKET).remove([old])
        paths[`${angle}_path`] = path
      }
      const row = {
        date,
        weight_lb: num(form.weight),
        waist_in: num(form.waist),
        neck_in: num(form.neck),
        height_in: num(form.height) ?? 68.1,
        manual_bf: num(form.manual),
        ...paths,
      }
      must(await supabase.from('checkins').upsert(row, { onConflict: 'date' }).select())
      onSaved()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!existing) return
    setBusy(true)
    const photos = [existing.front_path, existing.back_path, existing.side_path].filter((p): p is string => Boolean(p))
    if (photos.length) await supabase.storage.from(BUCKET).remove(photos)
    must(await supabase.from('checkins').delete().eq('id', existing.id))
    onSaved()
  }

  const field = (key: keyof typeof form, label: string, step: string, placeholder = '') => (
    <label className="block space-y-1">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-dim">{label}</span>
      <input
        className="w-full rounded-xl border border-line bg-ink/70 px-3 py-2.5 outline-none focus:border-white/50"
        type="number"
        inputMode="decimal"
        step={step}
        placeholder={placeholder}
        value={form[key]}
        onChange={(e) => setForm((p) => ({ ...p, [key]: e.target.value }))}
      />
    </label>
  )

  return (
    <>
      <motion.div className="fixed inset-0 z-40 bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <div className="pointer-events-none fixed inset-0 z-50 flex items-end justify-center lg:items-center">
        <motion.div
          className="pb-safe pointer-events-auto max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-white/20 bg-panel p-5 pb-7 lg:rounded-3xl lg:border"
          initial={{ y: '100%', opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: '100%', opacity: 0 }}
          transition={{ type: 'spring', damping: 30, stiffness: 320 }}
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold">Check-in</h2>
            <select
              value={date}
              onChange={(e) => onDate(e.target.value)}
              className="rounded-full border border-line bg-ink px-3 py-1.5 text-sm font-semibold"
              aria-label="Which Thursday"
            >
              {thursdays().map((d, i) => (
                <option key={d} value={d}>
                  {i === 0 ? 'This week · ' : ''}
                  {niceDate(d)}
                  {done.includes(d) ? ' ✓' : ''}
                </option>
              ))}
            </select>
          </div>
          <p className="mb-4 text-xs text-dim">Same spot, same lighting, same time of morning each week makes the compare honest.</p>

          <div className="mb-4 grid grid-cols-3 gap-2">
            {ANGLES.map((angle) => {
              const src = previews[angle] ?? (existing?.[`${angle}_path`] ? urls[existing[`${angle}_path`] as string] : undefined)
              return (
                <label key={angle} className="relative flex aspect-[3/4] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-white/25 bg-ink/60 text-dim hover:border-white/50">
                  {src ? <img src={src} alt={angle} className="absolute inset-0 h-full w-full object-cover" /> : <ImagePlus size={22} />}
                  <span className="relative mt-1 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold capitalize text-text">{angle}</span>
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => pick(angle, e.target.files?.[0])} />
                </label>
              )
            })}
          </div>

          <div className="grid grid-cols-2 gap-3">
            {field('weight', 'Weight (lb)', '0.1')}
            {field('waist', 'Waist at navel (in)', '0.05')}
            {field('neck', 'Neck (in)', '0.05', 'below the Adam’s apple')}
            {field('height', 'Height (in)', '0.1')}
          </div>
          <div className="mt-3">{field('manual', 'Your own reading, optional (%)', '0.1', 'scale or other estimate')}</div>

          <div className="mt-4 rounded-2xl border border-line bg-white/5 p-3 text-sm">
            {bf !== null ? (
              <>
                <p>
                  <span className="font-display text-xl font-bold text-mint glow-text">
                    {fmt(Math.max(0, bf - MARGIN), 0)}–{fmt(bf + MARGIN, 0)}%
                  </span>{' '}
                  <span className="text-dim">estimated body fat</span>
                </p>
                {m && (
                  <p className="text-dim">
                    ≈ {fmt(m.lean)} lb lean · {fmt(m.fat)} lb fat
                  </p>
                )}
                <p className="mt-1 text-[11px] text-dim">US Navy tape method, ±{MARGIN}%. Best for week-to-week trends.</p>
              </>
            ) : (
              <p className="text-dim">Add waist, neck and height for the estimate.</p>
            )}
          </div>

          {err && <p className="mt-3 text-sm text-bad">{err}</p>}
          <div className="mt-5 flex items-center justify-between">
            {existing ? (
              confirmDelete ? (
                <button type="button" disabled={busy} onClick={() => void remove()} className="rounded-full bg-bad/20 px-4 py-2.5 text-sm font-bold text-bad">
                  Tap again to delete
                </button>
              ) : (
                <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1 px-1 text-sm font-semibold text-bad">
                  <Trash2 size={15} /> Delete
                </button>
              )
            ) : (
              <span />
            )}
            <GlowButton onClick={() => void save()} disabled={busy}>
              {busy ? 'Saving…' : 'Save check-in'}
            </GlowButton>
          </div>
          {existing && <div className="mt-3"><Pill tone="quiet">Editing the {niceDate(date)} check-in</Pill></div>}
        </motion.div>
      </div>
    </>
  )
}
