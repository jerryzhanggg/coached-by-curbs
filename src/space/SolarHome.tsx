import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Music, Minus, Plus, RotateCcw, X } from 'lucide-react'
import { onSoundChange, setHumEnabled, sound, space } from '../lib/sound'
import { SpaceScene, PLANETS } from './Scene'
import type { BodyKey } from './Scene'
import { must, supabase } from '../lib/supabase'
import type { DayType, Lift, LiftSet, LogRow, MealItem, SplitDay, Target } from '../lib/supabase'
import { galaxyState } from '../lib/galaxy'
import { buildWeeks, toneOf } from '../lib/weeks'
import { fmt, fmtInt, fmtSigned, niceDate, todayISO, todayName } from '../lib/format'
import { GlowButton, Pill, useData } from '../components/ui'
import { TrendChart } from '../components/TrendChart'
import HomeCards from '../pages/HomeCards'

async function load() {
  const [logs, split, targets, lifts, meals, sets, breaks] = await Promise.all([
    supabase.from('daily_log').select('*').order('date'),
    supabase.from('training_split').select('*').order('sort_order'),
    supabase.from('targets').select('*'),
    supabase.from('lifts').select('*').order('sort_order'),
    supabase.from('meal_items').select('*').order('sort_order'),
    supabase.from('lift_sets').select('*').order('date'),
    supabase.from('diet_breaks').select('week_start'),
  ])
  return {
    logs: must<LogRow[]>(logs),
    split: must<SplitDay[]>(split),
    targets: must<Target[]>(targets),
    lifts: must<Lift[]>(lifts),
    meals: must<MealItem[]>(meals),
    sets: must<LiftSet[]>(sets),
    breaks: must<{ week_start: string }[]>(breaks).map((b) => b.week_start),
  }
}
type Data = Awaited<ReturnType<typeof load>>

const TITLES: Record<BodyKey, string> = {
  ship: 'Today',
  log: 'Log',
  progress: 'Progress',
  lifts: 'Lifts',
  training: 'Training',
  meals: 'Meals',
  targets: 'Targets',
}

/** The Home screen as a solar system: tap the ship or a planet to open its panel. */
export default function SolarHome() {
  const stage = useRef<HTMLDivElement>(null)
  const labels = useRef<HTMLDivElement>(null)
  const scene = useRef<SpaceScene | null>(null)
  const [sel, setSel] = useState<BodyKey | null>(null)
  const { data } = useData(load)

  useEffect(() => {
    if (!stage.current || !labels.current) return
    const s = new SpaceScene({
      container: stage.current,
      labels: labels.current,
      onSelect: (k) => setSel(k),
    })
    scene.current = s
    return () => {
      s.dispose()
      scene.current = null
    }
  }, [])

  const prevSel = useRef<BodyKey | null>(null)
  useEffect(() => {
    scene.current?.select(sel)
    if (sel === 'ship') space.rumble()
    else if (sel) space.whoosh()
    else if (prevSel.current) space.back()
    prevSel.current = sel
  }, [sel])

  // keep the Home music button in sync with the theme setting
  const [hum, setHum] = useState(sound.hum)
  useEffect(() => {
    const off = onSoundChange(() => setHum(sound.hum))
    return () => {
      off()
    }
  }, [])

  const weeks = data ? buildWeeks(data.logs, data.breaks) : []
  const latest = weeks.filter((w) => w.complete).at(-1) ?? null
  const galaxy = data ? galaxyState(data.logs, data.sets, weeks) : null

  // your galaxy: a star per workout, planets that grow and glow, a disk that thickens with consistency
  useEffect(() => {
    if (!galaxy || !scene.current) return
    scene.current.setWorkoutStars(galaxy.workouts)
    scene.current.setBoosts(galaxy.boosts)
    scene.current.setConsistency(galaxy.consistency)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  return (
    <>
      <div ref={stage} className="fixed inset-0 z-0" />
      <div ref={labels} className="pointer-events-none fixed inset-0 z-[1] overflow-hidden" />

      {/* Prompt and quick stat when nothing is open */}
      <AnimatePresence>
        {!sel && (
          <motion.div
            className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+64px)] z-10 flex justify-center px-4 lg:left-64 lg:top-14"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
          >
            <div className="flex items-center gap-3 rounded-full border border-line bg-ink/60 px-4 py-2 text-xs text-dim backdrop-blur-md">
              {latest && (
                <span className="font-display text-sm font-bold text-mint glow-text">
                  {fmt(latest.avg)} lb
                </span>
              )}
              {latest && <Pill tone={toneOf(latest.status)}>{latest.status}</Pill>}
              {galaxy && (
                <span className="text-text">
                  ✦ {galaxy.workouts.length} <span className="text-dim">stars</span>
                </span>
              )}
              <span className="hidden sm:inline">Drag to rotate · tap a planet or Today</span>
                          </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* The panel for whatever is selected */}
      <AnimatePresence>
        {sel && (
          <motion.aside
            key={sel}
            className="card fixed inset-x-3 bottom-[calc(var(--tabbar-h)+12px)] z-20 max-h-[56vh] overflow-y-auto p-5 lg:inset-x-auto lg:bottom-6 lg:right-6 lg:top-20 lg:max-h-none lg:w-[400px]"
            initial={{ opacity: 0, y: 40, rotateY: -8 }}
            animate={{ opacity: 1, y: 0, rotateY: 0 }}
            exit={{ opacity: 0, y: 40 }}
            transition={{ type: 'spring', damping: 26, stiffness: 260 }}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-xl font-bold tracking-wide">
                <span className="chrome-text">{TITLES[sel]}</span>
              </h2>
              <button type="button" onClick={() => setSel(null)} aria-label="Close" className="rounded-full p-1.5 text-dim hover:bg-white/5 hover:text-text">
                <X size={20} />
              </button>
            </div>
            {sel === 'ship' ? <HomeCards compact /> : data ? <PlanetPanel k={sel} data={data} /> : <p className="text-sm text-dim">Loading…</p>}
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Zoom controls */}
      {!sel && (
        <div className="fixed bottom-[calc(var(--tabbar-h)+12px)] right-2.5 z-10 flex flex-col gap-0.5 rounded-full border border-line bg-ink/60 p-0.5 backdrop-blur-md lg:bottom-6 lg:right-6 lg:gap-1.5 lg:p-1">
          <button type="button" aria-label="Zoom in" onClick={() => scene.current?.zoomBy(1 / 1.2)} className="pill grid h-8 w-8 place-items-center rounded-full lg:h-9 lg:w-9 text-dim hover:text-text">
            <Plus size={16} />
          </button>
          <button type="button" aria-label="Zoom out" onClick={() => scene.current?.zoomBy(1.2)} className="pill grid h-8 w-8 place-items-center rounded-full lg:h-9 lg:w-9 text-dim hover:text-text">
            <Minus size={16} />
          </button>
          <button type="button" aria-label={hum ? 'Turn off theme song' : 'Turn on theme song'} onClick={() => setHumEnabled(!hum)} className={`pill grid h-8 w-8 place-items-center rounded-full lg:h-9 lg:w-9 hover:text-text ${hum ? 'text-text' : 'text-dim/50'}`}>
            <Music size={15} />
          </button>
          <button type="button" aria-label="Reset view" onClick={() => scene.current?.resetView()} className="pill grid h-8 w-8 place-items-center rounded-full lg:h-9 lg:w-9 text-dim hover:text-text">
            <RotateCcw size={15} />
          </button>
        </div>
      )}

      {/* Quick-jump chips on desktop */}
      <div className={`pointer-events-none fixed bottom-6 left-64 z-10 hidden justify-center transition-[right] duration-500 lg:flex ${sel ? 'right-[424px]' : 'right-0'}`}>
        <div className="pointer-events-auto flex gap-2 rounded-full border border-line bg-ink/60 p-1.5 backdrop-blur-md">
          {(['ship', ...PLANETS.map((p) => p.key)] as BodyKey[]).map((k, i) => (
            <button
              key={k}
              type="button"
              onClick={() => setSel(sel === k ? null : k)}
              className={`pill rounded-full px-3.5 py-1.5 text-xs font-semibold ${sel === k ? 'glow-btn chrome-fill text-chrome-ink' : 'text-dim hover:text-text'}`}
            >
              <span className="mr-1.5 text-[10px] opacity-60">{i}</span>
              {TITLES[k]}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

function Row({ left, right }: { left: ReactNode; right: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line py-2.5 text-sm">
      <span className="min-w-0">{left}</span>
      <span className="shrink-0 text-dim tabular-nums">{right}</span>
    </div>
  )
}

function Big({ items }: { items: [string, string][] }) {
  return (
    <div className="mb-4 grid grid-cols-3 gap-2">
      {items.map(([v, l]) => (
        <div key={l} className="rounded-xl border border-line bg-white/5 p-2.5">
          <p className="font-display text-lg font-bold">{v}</p>
          <p className="text-[11px] uppercase tracking-wider text-dim">{l}</p>
        </div>
      ))}
    </div>
  )
}

function PlanetPanel({ k, data }: { k: Exclude<BodyKey, 'ship'>; data: Data }) {
  const navigate = useNavigate()
  const today = data.split.find((d) => d.day === todayName())
  const dayType: DayType = today?.carb_day ?? 'Medium'
  const target = data.targets.find((t) => t.day_type === dayType)
  const open = (to: string, label: string) => (
    <div className="mt-5 flex justify-end">
      <GlowButton onClick={() => navigate(to)}>
        {label} <ArrowRight size={16} />
      </GlowButton>
    </div>
  )

  if (k === 'log') {
    const todayRow = data.logs.find((l) => l.date === todayISO())
    const recent = [...data.logs].reverse().slice(0, 6)
    return (
      <>
        <Big items={[[todayRow?.weight_lb != null ? fmt(todayRow.weight_lb) : '—', 'today lb'], [todayRow?.steps != null ? `${(todayRow.steps / 1000).toFixed(1)}k` : '—', 'steps'], [todayRow?.sleep_h != null ? `${fmt(todayRow.sleep_h)} h` : '—', 'sleep']]} />
        {recent.map((r) => (
          <Row key={r.id} left={niceDate(r.date, true)} right={`${fmt(r.weight_lb)} lb`} />
        ))}
        {open('/log', todayRow ? 'Open log' : 'Log today')}
      </>
    )
  }
  if (k === 'progress') {
    const weeks = buildWeeks(data.logs, data.breaks)
    const complete = weeks.filter((w) => w.complete)
    const latest = complete.at(-1)
    const current = weeks.at(-1)?.complete === false ? weeks.at(-1) : undefined
    return (
      <>
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm text-dim">{latest ? `${latest.label} · ${latest.change === null ? 'baseline' : `${fmtSigned(latest.change)} lb`}` : 'Need 4 weigh-ins'}</p>
          {latest && <Pill tone={toneOf(latest.status)}>{latest.status}</Pill>}
        </div>
        <Big items={[[fmt(latest?.avg), 'avg lb'], [latest?.changePct != null ? `${fmtSigned(latest.changePct * 100)}%` : '—', 'per week'], [current ? `${current.weighIns}/4` : '—', 'this week']]} />
        <TrendChart narrow daily={data.logs.slice(-28).filter((r) => r.weight_lb !== null).map((r) => ({ x: r.date, y: Number(r.weight_lb) }))} weekly={complete.slice(-6).map((w) => ({ x: w.start, y: w.avg as number }))} height={130} />
        {open('/progress', 'Open progress')}
      </>
    )
  }
  if (k === 'lifts') {
    const todays = (today?.workout ?? '').toLowerCase()
    const tag = todays.includes('push') ? 'push' : todays.includes('pull') ? 'pull' : todays.includes('leg') ? 'sal' : ''
    const list = (tag ? data.lifts.filter((l) => (l.days ?? '').toLowerCase().includes(tag) || (l.days ?? '').toLowerCase().includes('every')) : data.lifts).slice(0, 9)
    return (
      <>
        <p className="mb-2 text-sm text-dim">{tag ? `Today's ${today?.workout} lifts · best sets` : 'Best sets'}</p>
        {list.map((l) => (
          <Row key={l.id} left={l.exercise} right={`${l.target_sets && l.target_reps ? `${l.target_sets}×${l.target_reps} · ` : ''}${l.weight_lb === null ? 'BW' : `${Number(l.weight_lb)} lb`}`} />
        ))}
        {open('/lifts', 'Open lifts')}
      </>
    )
  }
  if (k === 'training') {
    return (
      <>
        <Big items={[[today?.workout?.split(' (')[0] ?? '—', 'today'], [dayType, 'carb day'], [String(data.split.filter((d) => d.carb_day !== 'Rest').length), 'lift days']]} />
        {data.split.map((d) => (
          <Row key={d.id} left={<span className={d.day === todayName() ? 'font-semibold text-chrome' : ''}>{d.day}</span>} right={d.workout} />
        ))}
        {open('/plan?tab=training', 'Open training')}
      </>
    )
  }
  if (k === 'meals') {
    const groups: { name: string; foods: string[] }[] = []
    for (const m of data.meals.filter((x) => x.day_type === dayType)) {
      const name = (m.meal ?? 'Other').split(':')[0]
      const g = groups.find((x) => x.name === name)
      const food = `${m.food.split(' (')[0]}${m.amount !== null ? ` ${Number(m.amount)}` : ''}`
      if (g) g.foods.push(food)
      else groups.push({ name, foods: [food] })
    }
    return (
      <>
        <Big items={[[fmtInt(target?.kcal), 'kcal'], [`${fmtInt(target?.protein_g)}g`, 'protein'], [`${fmtInt(target?.carbs_g)}g`, 'carbs']]} />
        <p className="mb-2 text-sm text-dim">{dayType} day</p>
        {groups.map((g) => (
          <Row key={g.name} left={<span className="font-semibold">{g.name}</span>} right={<span className="block max-w-[200px] truncate text-right text-xs">{g.foods.join(' · ')}</span>} />
        ))}
        {open('/plan?tab=meals', 'Open meals')}
      </>
    )
  }
  // targets
  const order: DayType[] = ['High', 'Medium', 'Rest']
  return (
    <>
      <p className="mb-2 text-sm text-dim">Today is a {dayType} day</p>
      <Big items={[[fmtInt(target?.kcal), 'kcal'], [`${fmtInt(target?.protein_g)}g`, 'protein'], [`${fmtInt(target?.fat_g)}g`, 'fat']]} />
      {order.map((d) => {
        const t = data.targets.find((x) => x.day_type === d)
        return <Row key={d} left={<span className={d === dayType ? 'font-semibold text-chrome' : ''}>{d}</span>} right={`${fmtInt(t?.kcal)} kcal · ${fmtInt(t?.protein_g)}P ${fmtInt(t?.carbs_g)}C ${fmtInt(t?.fat_g)}F`} />
      })}
      {open('/plan?tab=targets', 'Open targets')}
    </>
  )
}
