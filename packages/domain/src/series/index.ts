import { addDays, addMonths, dayNumber, isLocalDate, MINUTES_PER_DAY, parseDate } from '../dates'
import type { SeriesChangeScope, Shift, ShiftSeries, ShiftTiming, Weekday } from '../types'

export type SeriesSchedule = Pick<ShiftSeries, 'startOn' | 'weekdays' | 'intervalWeeks' | 'occurrencesCount' | 'endOn'>
export type SeriesDatesResult = { dates: string[] } | { error: 'INVALID_SERIES' | 'SERIES_LIMIT_EXCEEDED' }

export function expandSeriesDates(schedule: SeriesSchedule): SeriesDatesResult {
  const { startOn, weekdays, intervalWeeks, occurrencesCount, endOn } = schedule
  if (!isLocalDate(startOn) || !weekdays.length ||
    weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6) ||
    !Number.isSafeInteger(intervalWeeks) || intervalWeeks < 1 ||
    (occurrencesCount === undefined) === (endOn === undefined) ||
    (occurrencesCount !== undefined && (!Number.isInteger(occurrencesCount) || occurrencesCount < 1)) ||
    (endOn !== undefined && (!isLocalDate(endOn) || endOn < startOn))) {
    return { error: 'INVALID_SERIES' }
  }

  const limit = addMonths(startOn, 6)
  if ((occurrencesCount ?? 0) > 52 || (endOn !== undefined && endOn > limit)) {
    return { error: 'SERIES_LIMIT_EXCEEDED' }
  }

  // Recurrence weeks start on Monday, in the week containing startOn.
  const startWeekday = (parseDate(startOn).getUTCDay() + 6) % 7
  const dates: string[] = []
  for (let date = startOn, offset = 0; date <= (endOn ?? limit); date = addDays(date, 1), offset++) {
    if (Math.floor((startWeekday + offset) / 7) % intervalWeeks !== 0 ||
      !weekdays.includes(parseDate(date).getUTCDay() as Weekday)) continue
    dates.push(date)
    if (dates.length === occurrencesCount) return { dates }
    if (dates.length > 52) return { error: 'SERIES_LIMIT_EXCEEDED' }
  }

  if (occurrencesCount !== undefined) return { error: 'SERIES_LIMIT_EXCEEDED' }
  return dates.length ? { dates } : { error: 'INVALID_SERIES' }
}

export type SeriesShiftChange = Partial<ShiftTiming & Pick<Shift, 'breaks' | 'note' | 'colorSyncMode' | 'googleEventColorId' | 'appColor'>> &
  { status?: Shift['status'] }

export interface SeriesChangePreview {
  changedShifts: Shift[]
  affectedDates: string[]
  changedCount: number
  protectedCount: number
  protectedWorkedCount: number
  protectedExceptionCount: number
  beforeEstimatedGrossYen: number | null
  afterEstimatedGrossYen: number | null
  differenceYen: number | null
}

export function previewSeriesChange(input: {
  series: readonly ShiftSeries[]
  shifts: readonly Shift[]
  selectedShift: Shift
  scope: SeriesChangeScope
  change: SeriesShiftChange
  estimate: (shifts: readonly Shift[]) => number | null
}): SeriesChangePreview {
  const { series, shifts, selectedShift, scope, change, estimate } = input
  const belongsToUser = (shift: Shift) => shift.userId === selectedShift.userId
  const selectedSeries = series.find((item) => item.id === selectedShift.seriesId &&
    item.userId === selectedShift.userId && item.workplaceId === selectedShift.workplaceId)
  const groupIds = new Set(series.filter((item) => selectedSeries &&
    item.userId === selectedSeries.userId && item.workplaceId === selectedSeries.workplaceId &&
    item.seriesGroupId === selectedSeries.seriesGroupId).map((item) => item.id))
  const occurrenceDate = (shift: Shift) => shift.originalLocalDate ?? shift.workOn
  const candidates = shifts.filter((shift) => belongsToUser(shift) && (
    scope === 'this_only' ? shift.id === selectedShift.id :
      shift.seriesId !== undefined && groupIds.has(shift.seriesId) &&
      (scope === 'all' || occurrenceDate(shift) >= occurrenceDate(selectedShift))
  ))

  let protectedWorkedCount = 0
  let protectedExceptionCount = 0
  const changedShifts: Shift[] = []
  for (const shift of candidates) {
    if (scope !== 'this_only' && shift.status === 'worked') {
      protectedWorkedCount++
    } else if (scope !== 'this_only' && (shift.exceptionState !== 'none' || shift.status === 'cancelled')) {
      protectedExceptionCount++
    } else {
      const entries = Object.entries(change).filter(([, value]) => value !== undefined)
      const hasChanges = entries.some(([key, value]) => {
        const previous = shift[key as keyof Shift]
        return key === 'breaks' ? JSON.stringify(value) !== JSON.stringify(previous) : value !== previous
      })
      if (!hasChanges) continue
      const updated: Shift = { ...shift, ...Object.fromEntries(entries) }
      if (updated.seriesId && (scope === 'this_only' || updated.status === 'cancelled')) {
        updated.exceptionState = updated.status === 'cancelled' ? 'cancelled' : 'modified'
      }
      changedShifts.push(updated)
    }
  }

  const affectedPeriods = new Set(changedShifts.map((shift) => shift.payPeriodId))
  const before = shifts.filter((shift) => belongsToUser(shift) && affectedPeriods.has(shift.payPeriodId))
  const updatedById = new Map(changedShifts.map((shift) => [shift.id, shift]))
  const beforeEstimatedGrossYen = before.length ? estimate(before) : 0
  const afterEstimatedGrossYen = before.length ? estimate(before.map((shift) => updatedById.get(shift.id) ?? shift)) : 0
  return {
    changedShifts,
    affectedDates: [...new Set(changedShifts.map((shift) => shift.workOn))].sort(),
    changedCount: changedShifts.length,
    protectedCount: protectedWorkedCount + protectedExceptionCount,
    protectedWorkedCount,
    protectedExceptionCount,
    beforeEstimatedGrossYen,
    afterEstimatedGrossYen,
    differenceYen: beforeEstimatedGrossYen === null || afterEstimatedGrossYen === null
      ? null : afterEstimatedGrossYen - beforeEstimatedGrossYen,
  }
}

type ConflictShift = Pick<Shift, 'workOn' | 'startMinute' | 'endMinute' | 'endDayOffset'> &
  Partial<Pick<Shift, 'id' | 'status' | 'workplaceId' | 'userId'>>

export function detectShiftConflicts<T extends ConflictShift>(
  candidate: ConflictShift,
  existing: readonly T[],
): { exact: T[]; partial: T[] } {
  const result: { exact: T[]; partial: T[] } = { exact: [], partial: [] }
  if (candidate.status === 'cancelled') return result
  const bounds = (shift: ConflictShift) => {
    const day = dayNumber(shift.workOn) * MINUTES_PER_DAY
    return [day + shift.startMinute, day + shift.endMinute + shift.endDayOffset * MINUTES_PER_DAY] as const
  }
  const [start, end] = bounds(candidate)
  for (const shift of existing) {
    if (shift.status === 'cancelled' || (candidate.id !== undefined && shift.id === candidate.id) ||
      (candidate.userId && shift.userId && candidate.userId !== shift.userId)) continue
    const [otherStart, otherEnd] = bounds(shift)
    const sameWorkplace = !candidate.workplaceId || !shift.workplaceId || candidate.workplaceId === shift.workplaceId
    if (start === otherStart && end === otherEnd && sameWorkplace) result.exact.push(shift)
    else if (start < otherEnd && otherStart < end) result.partial.push(shift)
  }
  return result
}
