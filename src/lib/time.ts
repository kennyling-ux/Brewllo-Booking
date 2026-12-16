// Malaysia time (UTC+8, no daylight saving). All rules count from the booking's start in MYT.
export const TZ = 'Asia/Kuala_Lumpur'
const OFFSET_MS = 8 * 60 * 60 * 1000
export const HOUR = 60 * 60 * 1000
export const DAY = 24 * HOUR

/** YYYY-MM-DD for the Malaysia-time calendar day of an instant. */
export function mytDate(d: Date = new Date()): string {
  return new Date(d.getTime() + OFFSET_MS).toISOString().slice(0, 10)
}

/** HH:MM in Malaysia time. */
export function mytTime(d: Date): string {
  return new Date(d.getTime() + OFFSET_MS).toISOString().slice(11, 16)
}

export function mytHour(d: Date = new Date()): number {
  return new Date(d.getTime() + OFFSET_MS).getUTCHours()
}

/** Instant for a Malaysia-time date and HH:MM. */
export function mytInstant(date: string, hm: string): Date {
  return new Date(`${date}T${hm}:00+08:00`)
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay()
}

export function minutesOf(hm: string): number {
  const [h, m] = hm.split(':').map(Number)
  return h * 60 + m
}

export function hmOf(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-MY', { timeZone: TZ, ...opts })
const dayFmt = fmt({ weekday: 'short', day: 'numeric', month: 'short' })
const longDayFmt = fmt({ weekday: 'long', day: 'numeric', month: 'long' })
const timeFmt = fmt({ hour: 'numeric', minute: '2-digit', hour12: true })

export function formatDay(date: string | Date, long = false): string {
  const d = typeof date === 'string' ? mytInstant(date, '12:00') : date
  return (long ? longDayFmt : dayFmt).format(d)
}

export function formatTime(d: Date | string): string {
  const dt = typeof d === 'string' ? new Date(d) : d
  return timeFmt.format(dt).replace(' ', '').toLowerCase()
}

export function formatHm(hm: string): string {
  return formatTime(mytInstant('2026-01-01', hm))
}

/** "Sat 19 Dec, 7:30pm" */
export function formatWhen(d: Date | string): string {
  const dt = typeof d === 'string' ? new Date(d) : d
  return `${formatDay(dt)}, ${formatTime(dt)}`
}
