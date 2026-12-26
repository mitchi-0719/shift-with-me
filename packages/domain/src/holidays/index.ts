import { addDays, dateInMonth, isLocalDate, parseDate } from '../dates'
import type { PaydayAdjustment, Workplace } from '../types'

// National Astronomical Observatory of Japan. Future dates use its projections.
const equinoxDays: Readonly<Record<number, readonly [number, number]>> = {
  2025: [20, 23],
  2026: [20, 23],
  2027: [21, 23],
  2028: [20, 22],
  2029: [20, 23],
  2030: [20, 23],
}

function nthMonday(year: number, month: number, occurrence: number): string {
  const first = dateInMonth(year, month, 1)
  return addDays(first, (8 - parseDate(first).getUTCDay()) % 7 + (occurrence - 1) * 7)
}

function holidaysInYear(year: number): Set<string> {
  const national = new Set([
    ...['01-01', '02-11', '02-23', '04-29', '05-03', '05-04', '05-05', '08-11', '11-03', '11-23']
      .map((suffix) => String(year).padStart(4, '0') + '-' + suffix),
    nthMonday(year, 0, 2),
    nthMonday(year, 6, 3),
    nthMonday(year, 8, 3),
    nthMonday(year, 9, 2),
  ])
  const equinox = equinoxDays[year]
  if (equinox) {
    national.add(dateInMonth(year, 2, equinox[0]))
    national.add(dateInMonth(year, 8, equinox[1]))
  }

  const holidays = new Set(national)
  for (const date of national) {
    const next = addDays(date, 1)
    if (national.has(addDays(date, 2))) holidays.add(next)
    if (parseDate(date).getUTCDay() === 0) {
      let substitute = next
      while (national.has(substitute)) substitute = addDays(substitute, 1)
      holidays.add(substitute)
    }
  }
  return holidays
}

const supportedHolidays = new Map(Object.keys(equinoxDays).map(Number).map((year) => [
  year, holidaysInYear(year),
]))

export function isJapaneseHoliday(ymd: string): boolean {
  if (!isLocalDate(ymd)) return false
  const year = Number(ymd.slice(0, 4))
  return (supportedHolidays.get(year) ?? holidaysInYear(year)).has(ymd)
}

export function adjustPayday(ymd: string, adjustment: PaydayAdjustment): string {
  if (adjustment === 'none') return ymd
  if (!isLocalDate(ymd)) throw new RangeError('Invalid payday')
  const direction = adjustment === 'previous_business_day' ? -1 : 1
  let date = ymd
  while ([0, 6].includes(parseDate(date).getUTCDay()) || isJapaneseHoliday(date)) {
    date = addDays(date, direction)
  }
  return date
}

export function computePayPeriodRange(
  workOn: string,
  workplace: Pick<Workplace, 'cutoffDay' | 'payDay' | 'payMonthOffset' | 'paydayAdjustment'>,
): { startsOn: string; endsBefore: string; expectedPayOn: string } {
  if (!isLocalDate(workOn)) throw new RangeError('Invalid work date')
  const date = parseDate(workOn)
  const year = date.getUTCFullYear()
  const closeMonth = date.getUTCMonth() + Number(date.getUTCDate() > workplace.cutoffDay)
  const dayInMonth = (month: number, day: number) =>
    day === 31 ? dateInMonth(year, month + 1, 0) : dateInMonth(year, month, day)
  const payOn = dayInMonth(closeMonth + workplace.payMonthOffset, workplace.payDay)
  return {
    startsOn: addDays(dayInMonth(closeMonth - 1, workplace.cutoffDay), 1),
    endsBefore: addDays(dayInMonth(closeMonth, workplace.cutoffDay), 1),
    expectedPayOn: adjustPayday(payOn, workplace.paydayAdjustment),
  }
}
