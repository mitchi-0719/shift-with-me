import { describe, expect, it } from 'vitest'
import { detectShiftConflicts, expandSeriesDates, previewSeriesChange } from './index'
import { createShiftSchema, createShiftSeriesSchema } from '../schemas'
import type { Shift, ShiftSeries } from '../types'

const owner = { userId: 'user', workplaceId: 'work' }
const initial: ShiftSeries = {
  ...owner, id: 'series', seriesGroupId: 'group', startOn: '2026-12-01',
  weekdays: [2, 4], intervalWeeks: 1, occurrencesCount: 8,
  startMinute: 1020, endMinute: 1200, endDayOffset: 0, breakMinutes: 0, unitCount: 1, revision: 1,
}

describe('series and conflicts', () => {
  it('counts Tuesday and Thursday together and applies the week interval', () => {
    expect(expandSeriesDates(initial)).toEqual({
      dates: ['2026-12-01', '2026-12-03', '2026-12-08', '2026-12-10', '2026-12-15',
        '2026-12-17', '2026-12-22', '2026-12-24'],
    })
    expect(expandSeriesDates({ ...initial, intervalWeeks: 2, occurrencesCount: 3 })).toEqual({
      dates: ['2026-12-01', '2026-12-03', '2026-12-15'],
    })
  })

  it('enforces both duration and count limits for either termination mode', () => {
    expect(expandSeriesDates({ ...initial, occurrencesCount: 53 })).toEqual({ error: 'SERIES_LIMIT_EXCEEDED' })
    expect(expandSeriesDates({ ...initial, intervalWeeks: 9 })).toEqual({ error: 'SERIES_LIMIT_EXCEEDED' })
    expect(expandSeriesDates({ ...initial, occurrencesCount: undefined, endOn: '2027-06-02' }))
      .toEqual({ error: 'SERIES_LIMIT_EXCEEDED' })
    expect(expandSeriesDates({ ...initial, occurrencesCount: undefined, endOn: '2026-12-08' }))
      .toEqual({ dates: ['2026-12-01', '2026-12-03', '2026-12-08'] })
    expect(createShiftSeriesSchema.safeParse({ ...initial, occurrencesCount: 53 }).success).toBe(false)
  })

  it('protects worked and cancelled occurrences across splits without replacing a cancellation', () => {
    const result = expandSeriesDates(initial)
    if ('error' in result) throw new Error(result.error)
    const shifts: Shift[] = result.dates.map((workOn, index) => ({
      ...owner, id: String(index), payPeriodId: 'period', seriesId: index < 4 ? initial.id : 'following',
      originalLocalDate: workOn, workOn, startMinute: 1020, endMinute: 1200, endDayOffset: 0,
      breakMinutes: 0, breaks: [], unitCount: 1, status: index === 2 ? 'cancelled' : index === 0 ? 'worked' : 'scheduled',
      exceptionState: index === 2 ? 'cancelled' : 'none', note: '', revision: 1,
    }))
    const [first, , third, fourth] = shifts
    if (!first || !third || !fourth) throw new Error('Missing fixtures')
    const following: ShiftSeries = { ...initial, id: 'following', splitFromId: initial.id }
    const estimate = (rows: readonly Shift[]) => rows.reduce((total, shift) =>
      total + (shift.status === 'cancelled' ? 0 : (shift.endMinute - shift.startMinute) * 20), 0)
    const input = { shifts, estimate, series: [initial, following], change: { startMinute: 1080 } }
    expect(previewSeriesChange({ ...input, selectedShift: first, scope: 'all' })).toMatchObject({
      changedCount: 6, protectedCount: 2, protectedWorkedCount: 1, protectedExceptionCount: 1, differenceYen: -7200,
    })
    const preview = previewSeriesChange({ ...input, selectedShift: fourth, scope: 'this_and_following' })
    expect(preview).toMatchObject({ changedCount: 5, protectedCount: 0, differenceYen: -6000 })
    expect(preview.changedShifts.map((shift) => shift.workOn)).toEqual(result.dates.slice(3))
    expect(previewSeriesChange({ ...input, selectedShift: third, scope: 'this_only', change: { status: 'scheduled' } }))
      .toMatchObject({ changedCount: 1, changedShifts: [{ exceptionState: 'modified' }], differenceYen: 3600 })
  })

  it('distinguishes exact, partial, touching and overnight conflicts', () => {
    const base = { workOn: '2026-01-10', startMinute: 540, endMinute: 780, endDayOffset: 0 as const }
    const exact = { ...base, id: 'exact' }
    const partial = { ...base, id: 'partial', startMinute: 720, endMinute: 840 }
    const touching = { ...base, id: 'touching', startMinute: 780, endMinute: 840 }
    expect(detectShiftConflicts(base, [exact, partial, touching])).toEqual({ exact: [exact], partial: [partial] })
    const night = { ...base, id: 'night', startMinute: 1320, endMinute: 120, endDayOffset: 1 as const }
    const morning = { ...base, workOn: '2026-01-11', startMinute: 60, endMinute: 180 }
    expect(detectShiftConflicts(morning, [night]).partial).toEqual([night])
  })

  it('checks that break intervals are within the shift and do not overlap', () => {
    const input = { ...owner, workOn: '2026-01-10', startMinute: 1320, endMinute: 120, endDayOffset: 1 }
    const first = { id: 'a', startMinuteFromShiftDate: 1410, endMinuteFromShiftDate: 1440 }
    expect(createShiftSchema.safeParse({ ...input, breaks: [first] }).success).toBe(true)
    expect(createShiftSchema.safeParse({ ...input, breaks: [
      first, { id: 'b', startMinuteFromShiftDate: 1430, endMinuteFromShiftDate: 1450 },
    ] }).success).toBe(false)
    expect(createShiftSchema.safeParse({ ...input, breaks: [
      { ...first, startMinuteFromShiftDate: 1300 },
    ] }).success).toBe(false)
  })
})
