import { describe, expect, it } from 'vitest'
import { adjustPayday, computePayPeriodRange, isJapaneseHoliday } from './index'

describe('Japanese holidays and pay periods', () => {
  it.each([
    '2025-01-01', '2025-01-13', '2025-02-11', '2025-02-24', '2025-03-20',
    '2025-04-29', '2025-05-03', '2025-05-04', '2025-05-05', '2025-05-06',
    '2025-07-21', '2025-08-11', '2025-09-15', '2025-09-23', '2025-10-13', '2025-11-03', '2025-11-24',
    '2026-09-22', '2027-03-21', '2027-03-22', '2028-09-22', '2029-09-24', '2030-11-04',
  ])('recognizes %s as a holiday', (date) => {
    expect(isJapaneseHoliday(date)).toBe(true)
  })

  it('distinguishes ordinary weekends and invalid dates from holidays', () => {
    expect(isJapaneseHoliday('2026-12-26')).toBe(false)
    expect(isJapaneseHoliday('2027-03-20')).toBe(false)
    expect(isJapaneseHoliday('2026-02-30')).toBe(false)
  })

  it('moves Sunday payday to Friday or over consecutive holidays', () => {
    expect(adjustPayday('2026-05-10', 'previous_business_day')).toBe('2026-05-08')
    expect(adjustPayday('2026-05-03', 'next_business_day')).toBe('2026-05-07')
    expect(adjustPayday('2026-05-10', 'none')).toBe('2026-05-10')
  })

  it('uses half-open periods based on the date of the start of an overnight shift', () => {
    const workplace = { cutoffDay: 20, payDay: 10, payMonthOffset: 1, paydayAdjustment: 'previous_business_day' } as const
    expect(computePayPeriodRange('2026-04-20', workplace)).toEqual({
      startsOn: '2026-03-21', endsBefore: '2026-04-21', expectedPayOn: '2026-05-08',
    })
    expect(computePayPeriodRange('2026-04-21', workplace)).toEqual({
      startsOn: '2026-04-21', endsBefore: '2026-05-21', expectedPayOn: '2026-06-10',
    })
    expect(computePayPeriodRange('2028-02-29', { ...workplace, cutoffDay: 31, payDay: 31, payMonthOffset: 0 }))
      .toEqual({ startsOn: '2028-02-01', endsBefore: '2028-03-01', expectedPayOn: '2028-02-29' })
  })
})
