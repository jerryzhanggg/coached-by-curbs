export const fmt = (n: number | null | undefined, d = 1) => (n === null || n === undefined ? '—' : Number(n).toFixed(d))
export const fmtInt = (n: number | null | undefined) => (n === null || n === undefined ? '—' : Math.round(Number(n)).toLocaleString('en-US'))
export const fmtSigned = (n: number | null | undefined, d = 1) =>
  n === null || n === undefined ? '—' : `${n > 0 ? '+' : ''}${n.toFixed(d)}`

const TZ = 'America/New_York'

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
export function msToCheckIn(now = new Date()): number {
  const ny = new Date(now.toLocaleString('en-US', { timeZone: TZ }))
  const next = new Date(ny)
  next.setHours(0, 0, 0, 0)
  next.setDate(next.getDate() + (7 - ny.getDay()))
  return next.getTime() - ny.getTime()
}

export const isOwnVideo = (url: string) => !url.includes('/search')
