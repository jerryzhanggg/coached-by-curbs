export const fmt = (n: number | null | undefined, d = 1) => (n === null || n === undefined ? '—' : Number(n).toFixed(d))
export const fmtInt = (n: number | null | undefined) => (n === null || n === undefined ? '—' : Math.round(Number(n)).toLocaleString('en-US'))
export const fmtSigned = (n: number | null | undefined, d = 1) =>
  n === null || n === undefined ? '—' : `${n > 0 ? '+' : ''}${n.toFixed(d)}`

let TZ = 'America/New_York'
/** Set from Settings on load, so dates follow the user's time zone. */
export function setTZ(tz: string | null | undefined) {
  if (!tz) return
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    TZ = tz
  } catch {
    /* unknown zone: keep the old one */
  }
}
export const getTZ = () => TZ

/** Minutes after midnight right now, in the user's time zone. */
export function nowMinutes() {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date())
  const g = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0)
  return g('hour') * 60 + g('minute')
}

/** Today's date in New York, as YYYY-MM-DD. */
export function todayISO(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date())
}

export function todayName(): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'long' }).format(new Date())
}

export function niceDate(iso: string, withWeekday = false): string {
  const d = new Date(`${iso}T12:00:00Z`)
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    ...(withWeekday ? { weekday: 'short' } : {}),
  }).format(d)
}

/** Milliseconds until next Sunday 00:00 in New York — the weekly check-in. */
/** Time until the Thursday check-in (photos + weight at the 6:10 AM weigh-in). 0 on Thursday after 6:10. */
export function msToCheckIn(now = new Date()): number {
  const ny = new Date(now.toLocaleString('en-US', { timeZone: TZ }))
  const next = new Date(ny)
  next.setHours(6, 10, 0, 0)
  const daysAhead = (4 - ny.getDay() + 7) % 7
  next.setDate(next.getDate() + daysAhead)
  if (daysAhead === 0 && ny >= next) {
    // it's Thursday: check-in day until midnight
    return 0
  }
  return next.getTime() - ny.getTime()
}

export const isOwnVideo = (url: string) => !url.includes('/search')
