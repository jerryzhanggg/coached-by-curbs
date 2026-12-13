import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Bike, Check, ChevronLeft, ChevronRight, Minus, Play, Plus, SkipForward, Timer, X } from 'lucide-react'
import { must, supabase } from '../lib/supabase'
import type { Lift, LiftSet } from '../lib/supabase'
import { todayISO } from '../lib/format'
import { chrome } from '../lib/sound'
import { celebrate } from './Flair'
import { buzz } from './Fidgets'

/** Which lifts belong to which session, matching the "Days" field on each lift. */
export const SESSIONS = [
  { key: 'push', label: 'Push', match: 'push' },
  { key: 'pull', label: 'Pull', match: 'pull' },
  { key: 'sal', label: 'Shoulders + Legs', match: 'sal' },
  { key: 'sat', label: 'Abs + Legs', match: 'sat' },
] as const
type SessionKey = (typeof SESSIONS)[number]['key']

/** Today's session from your split (Sun/Thu Push, Mon/Fri Pull, Tue SAL, Sat Abs + Legs, Wed rest). */
export function todaysSession(): SessionKey | null {
  const day = new Date(`${todayISO()}T12:00:00Z`).getUTCDay()
  return (['push', 'pull', 'sal', null, 'push', 'pull', 'sat'] as const)[day]
}

export function liftsFor(lifts: Lift[], key: SessionKey) {
  const m = SESSIONS.find((s) => s.key === key)!.match
  return lifts.filter((l) => {
    const d = (l.days ?? '').toLowerCase()
    return d.includes(m) || d.includes('every')
  })
}

type SetRow = { weight: string; reps: string; done: boolean }
const REST_CHOICES = [60, 90, 120, 180]

function playRestDone() {
  chrome.win()
  buzz([60, 80, 60, 80, 120])
}

/** Full-screen, big-button lift logger for the gym. */
export function GymMode({ lifts, sets, onClose, onSaved }: { lifts: Lift[]; sets: LiftSet[]; onClose: () => void; onSaved: () => void }) {
  const [session, setSession] = useState<SessionKey>(todaysSession() ?? 'push')
  const list = useMemo(() => liftsFor(lifts, session), [lifts, session])
  const [idx, setIdx] = useState(0)
  const [rows, setRows] = useState<Record<number, SetRow[]>>({})
  const [saved, setSaved] = useState<Set<number>>(new Set())
  const [rest, setRest] = useState(() => {
    try {
      return Number(localStorage.getItem('curbs-rest')) || 90
    } catch {
      return 90
    }
  })
  const [restEnd, setRestEnd] = useState<number | null>(null)
  const [now, setNow] = useState(Date.now())
  const [err, setErr] = useState<string | null>(null)
  const restWarned = useRef(false)

  // keep the screen awake while you lift
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    nav.wakeLock
      ?.request('screen')
      .then((l) => (lock = l))
      .catch(() => {})
    return () => {
      void lock?.release().catch(() => {})
    }
  }, [])

  // rest timer tick + chime when it ends
  useEffect(() => {
    if (restEnd === null) return
    restWarned.current = false
    const id = setInterval(() => {
      const t = Date.now()
      setNow(t)
      if (t >= restEnd) {
        playRestDone()
        setRestEnd(null)
      }
    }, 250)
    return () => clearInterval(id)
  }, [restEnd])

  useEffect(() => setIdx(0), [session])

  const lift = list[idx]
  const last = (id: number) => [...sets].filter((s) => s.lift_id === id).sort((a, b) => b.date.localeCompare(a.date))[0]

  const rowsFor = (l: Lift): SetRow[] => {
    if (rows[l.id]) return rows[l.id]
    const n = l.target_sets ?? 3
    const w = l.weight_lb === null ? '' : String(Number(l.weight_lb))
    return Array.from({ length: n }, () => ({ weight: w, reps: '', done: false }))
  }
  const setRow = (l: Lift, i: number, patch: Partial<SetRow>) => {
    const cur = rowsFor(l).map((r, k) => (k === i ? { ...r, ...patch } : r))
    setRows((all) => ({ ...all, [l.id]: cur }))
  }

  /** Save the best completed set for a lift (heaviest, then most reps), like logging on the Lifts page. */
  async function saveLift(l: Lift) {
    const done = rowsFor(l).filter((r) => r.done && r.reps !== '')
    if (!done.length || saved.has(l.id)) return
    const best = [...done].sort((a, b) => (Number(b.weight) || 0) - (Number(a.weight) || 0) || Number(b.reps) - Number(a.reps))[0]
    const weight = best.weight === '' ? null : Number(best.weight)
    const reps = Number(best.reps)
    const prevBest = Math.max(0, ...sets.filter((s) => s.lift_id === l.id && s.weight_lb !== null).map((s) => Number(s.weight_lb)))
    try {
      must(await supabase.from('lift_sets').insert({ lift_id: l.id, date: todayISO(), weight_lb: weight, reps }))
      must(await supabase.from('lifts').update({ weight_lb: weight, reps }).eq('id', l.id))
      setSaved((s) => new Set(s).add(l.id))
      if (weight !== null && prevBest > 0 && weight > prevBest) {
        chrome.win()
        celebrate(`New PR · ${l.exercise} ${weight} lb`, true)
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save')
    }
  }

  async function go(delta: number) {
    if (lift) await saveLift(lift)
    setRestEnd(null)
    setIdx((i) => Math.min(list.length - 1, Math.max(0, i + delta)))
  }

  async function finish() {
    if (lift) await saveLift(lift)
    onSaved()
    celebrate('Workout logged · new star ✦', true)
    chrome.win()
    onClose()
  }

  const remaining = restEnd === null ? 0 : Math.max(0, Math.ceil((restEnd - now) / 1000))
  const lastSet = lift ? last(lift.id) : undefined
  const r = lift ? rowsFor(lift) : []
  const doneCount = r.filter((x) => x.done).length

  return (
    <motion.div
      className="fixed inset-0 z-[80] flex flex-col bg-ink"
      style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'min(env(safe-area-inset-bottom), 18px)' }}
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 30 }}
    >
      {/* top bar */}
      <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-3">
        <div className="no-scrollbar -my-2 flex gap-1.5 overflow-x-auto py-2">
          {SESSIONS.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setSession(s.key)}
              className={`pill whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold ${s.key === session ? 'glow-btn chrome-fill text-chrome-ink' : 'border border-line text-dim'}`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <button type="button" onClick={onClose} aria-label="Close gym mode" className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line text-dim">
          <X size={20} />
        </button>
      </div>

      <CardioBar />

      {/* progress through the session */}
      <div className="flex gap-1 px-4">
        {list.map((l, i) => (
          <span key={l.id} className={`h-1 flex-1 rounded-full ${saved.has(l.id) ? 'bg-mint' : i === idx ? 'bg-chrome' : 'bg-white/10'}`} />
        ))}
      </div>

      {!lift ? (
        <p className="flex-1 p-6 text-dim">No lifts set for this session. Add the session name to a lift’s Days on the Lifts page.</p>
      ) : (
        <div className="flex-1 overflow-y-auto px-4 pb-4 pt-5">
          <p className="text-xs font-semibold uppercase tracking-widest text-dim">
            {idx + 1} of {list.length}
          </p>
          <h2 className="font-display mt-1 text-[28px] font-bold leading-tight">{lift.exercise}</h2>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            {lift.target_sets && lift.target_reps && (
              <span className="rounded-full border border-white/25 bg-white/5 px-3 py-1 font-semibold tabular-nums">
                {lift.target_sets} × {lift.target_reps}
              </span>
            )}
            {lastSet && (
              <span className="text-dim">
                Last: {lastSet.weight_lb === null ? 'BW' : `${Number(lastSet.weight_lb)} lb`} × {lastSet.reps ?? '—'}
              </span>
            )}
            {lift.video_url && (
              <a href={lift.video_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-dim underline-offset-4 hover:underline">
                <Play size={13} /> Form video
              </a>
            )}
          </div>
          {lift.form_cue && <p className="mt-3 rounded-2xl border border-line bg-white/5 px-4 py-3 text-[15px]">🎯 {lift.form_cue}</p>}

          <ul className="mt-5 space-y-3">
            {r.map((row, i) => (
              <li key={i} className={`flex items-center gap-2 rounded-2xl border p-2.5 ${row.done ? 'border-mint/50 bg-mint/10' : 'border-line bg-white/[0.03]'}`}>
                <span className="w-7 text-center text-sm font-bold text-dim">{i + 1}</span>
                <Stepper
                  label="lb"
                  value={row.weight}
                  step={2.5}
                  placeholder="BW"
                  onChange={(v) => setRow(lift, i, { weight: v })}
                />
                <Stepper label="reps" value={row.reps} step={1} placeholder={lastSet?.reps ? String(lastSet.reps) : '—'} onChange={(v) => setRow(lift, i, { reps: v })} />
                <button
                  type="button"
                  aria-label={row.done ? `Undo set ${i + 1}` : `Finish set ${i + 1}`}
                  onClick={() => {
                    if (row.done) return setRow(lift, i, { done: false })
                    const reps = row.reps || (lastSet?.reps ? String(lastSet.reps) : '')
                    if (!reps) return setErr('Enter your reps first')
                    setErr(null)
                    setRow(lift, i, { done: true, reps })
                    buzz(20)
                    if (i < r.length - 1 || idx < list.length - 1) setRestEnd(Date.now() + rest * 1000)
                  }}
                  className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl ${row.done ? 'bg-mint text-mint-ink' : 'chrome-fill glow-btn text-chrome-ink'}`}
                >
                  <Check size={26} strokeWidth={3} />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setRows((all) => ({ ...all, [lift.id]: [...r, { weight: r.at(-1)?.weight ?? '', reps: '', done: false }] }))}
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-dim"
          >
            <Plus size={15} /> Add a set
          </button>
          {err && <p className="mt-3 text-sm text-bad">{err}</p>}
          <p className="mt-2 text-xs text-dim">
            {doneCount}/{r.length} sets done · your best set saves when you move on
          </p>
        </div>
      )}

      {/* rest timer */}
      <AnimatePresence>
        {restEnd !== null && (
          <motion.div
            className="mx-4 mb-3 flex items-center gap-3 rounded-2xl border border-mint/40 bg-mint/10 p-3"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
          >
            <Timer size={22} className="text-mint" />
            <span className="font-display text-3xl font-bold tabular-nums text-mint">
              {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}
            </span>
            <div className="ml-auto flex gap-1.5">
              <button type="button" onClick={() => setRestEnd((e) => (e ?? Date.now()) + 15000)} className="rounded-full border border-line px-3 py-2 text-xs font-semibold">
                +15s
              </button>
              <button type="button" onClick={() => setRestEnd(null)} className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-2 text-xs font-semibold">
                <SkipForward size={13} /> Skip
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {restEnd === null && (
        <div className="mx-4 mb-3 flex items-center gap-2 text-xs text-dim">
          <Timer size={14} /> Rest
          {REST_CHOICES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setRest(s)
                try {
                  localStorage.setItem('curbs-rest', String(s))
                } catch {
                  /* ignore */
                }
              }}
              className={`rounded-full px-2.5 py-1 font-semibold ${s === rest ? 'bg-white/10 text-text' : ''}`}
            >
              {s < 120 ? `${s}s` : `${s / 60}m`}
            </button>
          ))}
        </div>
      )}

      {/* bottom controls */}
      <div className="flex gap-3 px-4 pb-2">
        <button type="button" disabled={idx === 0} onClick={() => void go(-1)} className="grid h-14 w-14 place-items-center rounded-2xl border border-line text-dim disabled:opacity-30" aria-label="Previous exercise">
          <ChevronLeft size={24} />
        </button>
        {idx < list.length - 1 ? (
          <button type="button" onClick={() => void go(1)} className="chrome-fill glow-btn flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl text-base font-bold text-chrome-ink">
            Next exercise <ChevronRight size={20} />
          </button>
        ) : (
          <button type="button" onClick={() => void finish()} className="flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-mint text-base font-bold text-mint-ink">
            Finish workout ✦
          </button>
        )}
      </div>
    </motion.div>
  )
}

function Stepper({ label, value, step, placeholder, onChange }: { label: string; value: string; step: number; placeholder: string; onChange: (v: string) => void }) {
  const bump = (d: number) => {
    const n = (Number(value) || 0) + d
    onChange(n <= 0 ? '' : String(Math.round(n * 10) / 10))
  }
  return (
    <div className="flex min-w-0 flex-1 items-center rounded-xl bg-white/5">
      <button type="button" aria-label={`Less ${label}`} onClick={() => bump(-step)} className="grid h-12 w-9 shrink-0 place-items-center text-dim">
        <Minus size={16} />
      </button>
      <label className="flex min-w-0 flex-1 flex-col items-center">
        <input
          inputMode="decimal"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ''))}
          className="w-full bg-transparent text-center text-xl font-bold tabular-nums outline-none placeholder:text-dim/50"
        />
        <span className="-mt-0.5 text-[10px] uppercase tracking-wider text-dim">{label}</span>
      </label>
      <button type="button" aria-label={`More ${label}`} onClick={() => bump(step)} className="grid h-12 w-9 shrink-0 place-items-center text-dim">
        <Plus size={16} />
      </button>
    </div>
  )
}

const CARDIO_MIN = 10
type CardioKey = 'cardio_pre_min' | 'cardio_post_min'

/** 10 min cardio before and after lifting: tap to start a timer; it saves the minutes to today's log. */
function CardioBar() {
  const [done, setDone] = useState<Record<CardioKey, number | null>>({ cardio_pre_min: null, cardio_post_min: null })
  const [run, setRun] = useState<{ key: CardioKey; start: number } | null>(null)
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    void supabase
      .from('daily_log')
      .select('cardio_pre_min, cardio_post_min')
      .eq('date', todayISO())
      .then(({ data }) => {
        const r = (data as { cardio_pre_min: number | null; cardio_post_min: number | null }[] | null)?.[0]
        if (r) setDone({ cardio_pre_min: r.cardio_pre_min, cardio_post_min: r.cardio_post_min })
      })
  }, [])

  async function save(key: CardioKey, min: number) {
    setDone((d) => ({ ...d, [key]: min }))
    await supabase.from('daily_log').upsert({ date: todayISO(), [key]: min }, { onConflict: 'date' })
  }

  useEffect(() => {
    if (!run) return
    const id = setInterval(() => {
      const t = Date.now()
      setNow(t)
      if (t - run.start >= CARDIO_MIN * 60000) {
        playRestDone()
        void save(run.key, CARDIO_MIN)
        setRun(null)
      }
    }, 250)
    return () => clearInterval(id)
  }, [run])

  const chip = (key: CardioKey, label: string) => {
    const mins = done[key]
    const running = run?.key === key
    const left = running ? Math.max(0, CARDIO_MIN * 60 - Math.floor((now - run.start) / 1000)) : 0
    return (
      <button
        type="button"
        onClick={() => {
          if (running) {
            // stopping early still counts the minutes you did
            const m = Math.max(1, Math.round((Date.now() - run.start) / 60000))
            void save(key, m)
            setRun(null)
          } else if (mins) void save(key, 0).then(() => setDone((d) => ({ ...d, [key]: null })))
          else {
            setNow(Date.now())
            setRun({ key, start: Date.now() })
          }
        }}
        className={`flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold tabular-nums ${
          mins ? 'bg-mint/15 text-mint' : running ? 'border border-mint/50 text-mint' : 'border border-line text-dim'
        }`}
      >
        {mins ? <Check size={14} /> : <Bike size={14} />}
        {mins ? `${label} · ${mins} min` : running ? `${label} ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} · stop` : `${label} ${CARDIO_MIN} min`}
      </button>
    )
  }

  return (
    <div className="flex gap-2 px-4 pb-2">
      {chip('cardio_pre_min', 'Warm-up')}
      {chip('cardio_post_min', 'Cool-down')}
    </div>
  )
}
