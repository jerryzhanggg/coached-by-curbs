import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Dumbbell } from 'lucide-react'
import { todaysSession } from '../components/GymMode'
import { motion } from 'framer-motion'
import { Sparkles } from 'lucide-react'
import { must, supabase } from '../lib/supabase'
import type { LogRow, SplitDay, Target } from '../lib/supabase'
import { buildWeeks, toneOf } from '../lib/weeks'
import { smartCoach } from '../lib/coach'
import type { Advice, CoachChange, CoachChangeRow } from '../lib/coach'
import { chrome } from '../lib/sound'
import { celebrate } from '../components/Flair'
import { fmt, fmtInt, fmtSigned, msToCheckIn, niceDate, todayISO, todayName } from '../lib/format'
import { GlowButton, Loading, Pill, useData } from '../components/ui'
import { TrendChart } from '../components/TrendChart'
import { RevealText } from '../components/Flair'
import { buzz, replay } from '../components/Fidgets'

/** The number, which spins up from zero again whenever you tap it. */
function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(value)
  function spin() {
    buzz([6, 30, 6])
    const start = performance.now()
    const tick = (now: number) => {
      const p = Math.min((now - start) / 900, 1)
      const eased = 1 - Math.pow(1 - p, 4)
      setShown(value * eased)
      if (p < 1) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }
  return (
    <span className="cursor-pointer select-none tabular-nums" onPointerDown={spin}>
      {shown.toFixed(1)}
    </span>
  )
}

async function load() {
  const [logs, split, targets, changes, breaks] = await Promise.all([
    supabase.from('daily_log').select('*').order('date'),
    supabase.from('training_split').select('*'),
    supabase.from('targets').select('*'),
    supabase.from('coach_changes').select('*').order('created_at', { ascending: false }).limit(10),
    supabase.from('diet_breaks').select('week_start'),
  ])
  return { logs: must<LogRow[]>(logs), split: must<SplitDay[]>(split), targets: must<Target[]>(targets), changes: must<CoachChangeRow[]>(changes), breaks: must<{ week_start: string }[]>(breaks).map((b) => b.week_start) }
}

/** Apply the coach's suggestion to your targets, and keep a record so it can be undone. */
async function applyAdvice(targets: Target[], action: NonNullable<Advice['action']>) {
  const changes: CoachChange[] = action.deltas.map(({ day_type, carbs }) => {
    const t = targets.find((x) => x.day_type === day_type)
    const cb = Number(t?.carbs_g ?? 0)
    const kb = Number(t?.kcal ?? 0)
    return { day_type, carbs_before: cb, carbs_after: Math.max(0, cb + carbs), kcal_before: kb, kcal_after: Math.max(0, kb + carbs * 4) }
  })
  for (const c of changes) must(await supabase.from('targets').update({ carbs_g: c.carbs_after, kcal: c.kcal_after }).eq('day_type', c.day_type))
  must(await supabase.from('coach_changes').insert({ summary: action.summary, changes }))
}

async function undoChange(row: CoachChangeRow) {
  for (const c of row.changes) must(await supabase.from('targets').update({ carbs_g: c.carbs_before, kcal: c.kcal_before }).eq('day_type', c.day_type))
  must(await supabase.from('coach_changes').update({ undone: true }).eq('id', row.id))
}

function CoachCard({ advice, targets, lastWeek, onChanged }: { advice: Advice; targets: Target[]; lastWeek: string | null; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const run = async (fn: () => Promise<void>, msg: string) => {
    setBusy(true)
    setErr(null)
    try {
      await fn()
      chrome.save()
      celebrate(msg)
      onChanged()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="card p-5">
      <div className="mb-2 flex items-center gap-2 text-chrome">
        <Sparkles size={16} />
        <p className="text-xs font-bold uppercase tracking-widest">Coach’s note</p>
        <span className="ml-auto">
          <Pill tone={advice.tone}>{advice.tone === 'good' ? 'On track' : advice.tone === 'bad' ? 'Adjust' : advice.tone === 'warn' ? 'Watch' : 'Info'}</Pill>
        </span>
      </div>
      <p className="font-semibold">{advice.title}</p>
      <p className="mt-1 text-sm leading-relaxed text-dim">{advice.body}</p>
      {advice.action && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <GlowButton onClick={() => void run(() => applyAdvice(targets, advice.action!), 'Targets updated')}>{busy ? 'Applying…' : `Apply: ${advice.action.label}`}</GlowButton>
          <span className="text-xs text-dim">Updates your Targets; you can undo it.</span>
        </div>
      )}
      {advice.recent && (
        <button type="button" disabled={busy} onClick={() => void run(() => undoChange(advice.recent!), 'Change undone')} className="mt-3 text-sm font-semibold text-dim underline-offset-4 hover:text-text hover:underline">
          Undo this change
        </button>
      )}
      {advice.breakWeek ? (
        <button type="button" disabled={busy} onClick={() => void run(async () => void must(await supabase.from('diet_breaks').delete().eq('week_start', advice.breakWeek!)), 'Break unmarked')} className="mt-3 block text-xs font-semibold text-dim underline-offset-4 hover:text-text hover:underline">
          Not a break? Unmark last week
        </button>
      ) : (
        lastWeek && (
          <button type="button" disabled={busy} onClick={() => void run(async () => void must(await supabase.from('diet_breaks').upsert({ week_start: lastWeek })), 'Marked as a diet break')} className="mt-3 block text-xs font-semibold text-dim underline-offset-4 hover:text-text hover:underline">
            Was last week a diet break? Mark it
          </button>
        )
      )}
      {err && <p className="mt-2 text-sm text-bad">{err}</p>}
    </section>
  )
}

function Countdown() {
  const [ms, setMs] = useState(msToCheckIn())
  useEffect(() => {
    const t = setInterval(() => setMs(msToCheckIn()), 1000)
    return () => clearInterval(t)
  }, [])
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s === 0)
    return (
      <Link to="/progress" className="flex items-center justify-between rounded-2xl border border-mint/40 bg-mint/10 px-4 py-3 text-sm font-semibold text-mint">
        Check-in day: photos + weight <span aria-hidden="true">→</span>
      </Link>
    )
  const parts = [
    [Math.floor(s / 86400), 'Days'],
    [Math.floor((s % 86400) / 3600), 'Hrs'],
    [Math.floor((s % 3600) / 60), 'Min'],
    [s % 60, 'Sec'],
  ] as const
  return (
    <div className="grid grid-cols-4 gap-2">
      {parts.map(([v, l]) => (
        <div
          key={l}
          className="cursor-pointer select-none rounded-2xl border border-line bg-ink/60 py-2 text-center"
          onPointerDown={(e) => {
            replay(e.currentTarget, 'flip')
            buzz(8)
          }}
        >
          <div className="font-display text-2xl font-bold tabular-nums text-chrome glow-text">{String(v).padStart(2, '0')}</div>
          <div className="text-[10px] font-semibold uppercase tracking-widest text-dim">{l}</div>
        </div>
      ))}
    </div>
  )
}

export default function HomeCards({ compact = false }: { compact?: boolean }) {
  const { data, error, reload } = useData(load)
  const navigate = useNavigate()
  if (!data) return <Loading error={error} />
  const weeks = buildWeeks(data.logs, data.breaks)
  const complete = weeks.filter((w) => w.complete)
  const latest = complete.at(-1) ?? null
  const current = weeks.at(-1)?.complete === false ? weeks.at(-1)! : null
  const advice = smartCoach(weeks, data.targets, data.changes, data.breaks)
  const today = data.split.find((d) => d.day === todayName())
  const target = data.targets.find((t) => t.day_type === today?.carb_day)
  const loggedToday = data.logs.some((l) => l.date === todayISO() && l.weight_lb !== null)
  const recent = data.logs.slice(-28)

  return (
    <div className={compact ? 'space-y-4' : 'space-y-4 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0'}>
      <div className={`flex items-end justify-between ${compact ? '' : 'lg:col-span-2'}`}>
        <div>
          <p className="text-sm text-dim">{niceDate(todayISO(), true)}</p>
          <h1 className="font-display text-3xl font-bold lg:text-4xl"><RevealText text="Hey Jerry" /></h1>
        </div>
        <div className="flex gap-2">
          {todaysSession() && (
            <button type="button" onClick={() => navigate('/lifts?gym=1')} aria-label="Gym mode" className="pill grid h-10 w-10 place-items-center rounded-full border border-line text-dim hover:text-text">
              <Dumbbell size={18} />
            </button>
          )}
          <GlowButton onClick={() => navigate('/log')}>{loggedToday ? 'Logged ✓' : 'Log today'}</GlowButton>
        </div>
      </div>

      <motion.section className={`card card-hot p-5 ${compact ? '' : 'lg:col-span-2'}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-dim">Weekly average</p>
            <p className="font-display text-4xl font-bold text-mint glow-text">{latest ? <CountUp value={latest.avg as number} /> : '—'}<span className="ml-1 text-lg text-dim">lb</span></p>
            <p className="text-sm text-dim">{latest ? `${latest.label} · ${latest.change === null ? 'baseline' : `${fmtSigned(latest.change)} lb vs last week`}` : 'Need 4 weigh-ins'}</p>
          </div>
          {latest && <Pill tone={toneOf(latest.status)}>{latest.status}</Pill>}
        </div>
        <div className="mt-3">
          <TrendChart daily={recent.filter((r) => r.weight_lb !== null).map((r) => ({ x: r.date, y: Number(r.weight_lb) }))} weekly={complete.slice(-6).map((w) => ({ x: w.start, y: w.avg as number }))} height={140} narrow={compact} />
        </div>
      </motion.section>

      <CoachCard advice={advice} targets={data.targets} lastWeek={weeks.filter((w) => w.complete).at(-1)?.start ?? null} onChanged={reload} />

      <section className="card p-5">
        <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-dim">Thursday check-in in</p>
        <Countdown />
        {current && <p className="mt-3 text-center text-xs text-dim">This week: {current.weighIns} of 4 weigh-ins · avg so far {fmt(current.avg)} lb</p>}
      </section>

      <div className={`grid grid-cols-2 gap-3 ${compact ? '' : 'lg:col-span-2 lg:gap-4'}`}>
        <Link to="/plan" className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-dim">Today</p>
          <p className="mt-1 font-semibold">{today?.workout ?? '—'}</p>
          {today?.carb_day && <div className="mt-2"><Pill tone="quiet">{today.carb_day} day</Pill></div>}
        </Link>
        <Link to="/plan?tab=meals" className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-dim">Targets</p>
          <p className="mt-1 font-display text-xl font-bold">{fmtInt(target?.kcal)} <span className="text-xs text-dim">kcal</span></p>
          <p className="text-xs text-dim">{fmtInt(target?.protein_g)}P · {fmtInt(target?.carbs_g)}C · {fmtInt(target?.fat_g)}F</p>
        </Link>
      </div>
    </div>
  )
}
