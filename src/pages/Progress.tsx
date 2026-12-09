import { must, supabase } from '../lib/supabase'
import type { LogRow } from '../lib/supabase'
import { buildWeeks, toneOf } from '../lib/weeks'
import { fmt, fmtInt, fmtSigned, niceDate } from '../lib/format'
import { Loading, PageTitle, Pill, useData } from '../components/ui'
import { TrendChart } from '../components/TrendChart'
import CheckIns from './CheckIns'

export default function Progress() {
  const { data: all, error } = useData(async () => {
    const [logs, breaks] = await Promise.all([supabase.from('daily_log').select('*').order('date'), supabase.from('diet_breaks').select('week_start')])
    return { logs: must<LogRow[]>(logs), breaks: must<{ week_start: string }[]>(breaks).map((b) => b.week_start) }
  })
  if (!all) return <Loading error={error} />
  const data = all.logs
  const weeks = buildWeeks(data, all.breaks)
  const complete = weeks.filter((w) => w.complete)
  const first = complete[0]
  const last = complete.at(-1)
  return (
    <div className="space-y-4">
      <PageTitle>Progress</PageTitle>
      <CheckIns />
      <section className="card card-hot p-4">
        <TrendChart daily={data.filter((r) => r.weight_lb !== null).map((r) => ({ x: r.date, y: Number(r.weight_lb) }))} weekly={complete.map((w) => ({ x: w.start, y: w.avg as number }))} height={200} />
        {first && last && first !== last && (
          <p className="mt-2 text-center text-sm text-dim">
            Since {niceDate(first.start)}: <span className="font-semibold text-mint">{fmtSigned((last.avg as number) - (first.avg as number))} lb</span> on the weekly average
          </p>
        )}
      </section>
      <p className="text-xs text-dim">Weeks run Sunday–Saturday and count once they have 4 weigh-ins.</p>
      <ul className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
        {[...weeks].reverse().map((w) => (
          <li key={w.start} className="card p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="font-semibold">
                {w.label} <span className="text-sm font-normal text-dim">from {niceDate(w.start)}</span>
              </p>
              <Pill tone={toneOf(w.status)}>{w.complete ? w.status : `${w.weighIns} of 4 weigh-ins`}</Pill>
            </div>
            <dl className="mt-3 grid grid-cols-4 gap-2 text-sm">
              <Stat label="Avg" value={`${fmt(w.avg)}`} />
              <Stat label="Change" value={w.changePct === null ? '—' : `${fmtSigned(w.changePct * 100)}%`} />
              <Stat label="Waist" value={fmt(w.waist, 2)} />
              <Stat label="Steps" value={fmtInt(w.steps)} />
            </dl>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-wider text-dim">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  )
}
