export const MINUTES_PER_DAY = 1440
const DAY_MS = 86_400_000

export function parseDate(ymd: string): Date {
  return new Date(ymd + 'T00:00:00.000Z')
}

export function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function isLocalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = parseDate(value)
  return Number.isFinite(date.getTime()) && formatDate(date) === value
}

export function addDays(ymd: string, days: number): string {
  return formatDate(new Date(parseDate(ymd).getTime() + days * DAY_MS))
}

export function dayNumber(ymd: string): number {
  return parseDate(ymd).getTime() / DAY_MS
}

export function dateInMonth(year: number, month: number, day: number): string {
  const date = new Date(0)
  date.setUTCFullYear(year, month, day)
  return formatDate(date)
}

export function addMonths(ymd: string, months: number): string {
  const date = parseDate(ymd)
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth() + months
  const lastDay = parseDate(dateInMonth(year, month + 1, 0)).getUTCDate()
  return dateInMonth(year, month, Math.min(date.getUTCDate(), lastDay))
}

/** A half-open interval on the 24-hour clock. Equal endpoints disable the band. */
export function minuteInBand(minute: number, start: number, end: number): boolean {
  return start <= end ? start <= minute && minute < end : minute >= start || minute < end
}
