import { describe, expect, it } from 'vitest'
import {
  aggregateByTimeAxis, calculatePeriodPayroll, calculateShiftPay, computeAnnualTargetProgress, summarizePeriod,
} from '../index'
import type { PayPeriod, PayPolicy, PayReceipt, Shift, WageRate } from '../index'

const owner = { userId: 'user', workplaceId: 'work' }
const period: PayPeriod = {
  ...owner, id: 'period', startsOn: '2025-12-21', endsBefore: '2026-01-21',
  expectedPayOn: '2026-02-10', revision: 1,
}
const hourly: WageRate = { ...owner, id: 'rate', effectiveFrom: '2025-12-01', payType: 'base_hourly', baseHourlyYen: 1250 }
const policy: PayPolicy = {
  ...owner, id: 'policy', effectiveFrom: '2025-12-01', transportUnit: 'per_shift', transportYen: 0,
  nightStartMinute: 1320, nightEndMinute: 300, nightPremiumPercent: 25,
  holidayWeekdays: [0, 6], includeJapaneseHolidays: true, holidayPremiumPercent: 10,
}

function shift(overrides: Partial<Shift> = {}): Shift {
  return {
    ...owner, id: 'shift', payPeriodId: period.id, exceptionState: 'none', workOn: '2026-01-07',
    startMinute: 600, endMinute: 660, endDayOffset: 0, breakMinutes: 0, breaks: [], unitCount: 1,
    status: 'scheduled', note: '', revision: 1, ...overrides,
  }
}

describe('calculateShiftPay', () => {
  it('uses the most recent applicable rate, reports missing rates, and honors worked-shift locks', () => {
    const january = { ...hourly, id: 'january', effectiveFrom: '2026-01-01' }
    const revised = { ...hourly, id: 'revised', effectiveFrom: '2026-01-05', baseHourlyYen: 1350 }
    const december = shift({ workOn: '2025-12-28' })
    expect(calculateShiftPay(december, [revised, january])).toEqual({ shiftId: 'shift', error: 'MISSING_RATE' })
    expect(calculateShiftPay(shift(), [revised, january])).toMatchObject({ estimatedGrossYen: 1350 })
    expect(calculateShiftPay(december, [revised, hourly])).toMatchObject({ estimatedGrossYen: 1250 })
    expect(calculateShiftPay(shift({ status: 'worked', lockedHourlyYen: 1250 }), [revised]))
      .toMatchObject({ estimatedGrossYen: 1250 })
    expect(calculateShiftPay(shift({ status: 'scheduled', lockedHourlyYen: 1250 }), [revised]))
      .toMatchObject({ estimatedGrossYen: 1350 })
  })

  it('subtracts exact overnight breaks and marks a missing allocation provisional', () => {
    const night = shift({ startMinute: 1260, endMinute: 120, endDayOffset: 1, breakMinutes: 30 })
    const exact = calculateShiftPay({ ...night, breaks: [{
      id: 'break', startMinuteFromShiftDate: 1410, endMinuteFromShiftDate: 1440,
    }] }, [hourly], [policy])
    expect(exact).toMatchObject({ baseMinutes: 270, nightMinutes: 210, isProvisional: false })
    expect(calculateShiftPay(night, [hourly], [policy])).toMatchObject({ baseMinutes: 270, isProvisional: true })
    expect(calculateShiftPay(shift({ breakMinutes: 10 }), [hourly], [policy]))
      .toMatchObject({ baseMinutes: 50, isProvisional: false })
  })

  it('adds holiday and night premiums independently', () => {
    const result = calculateShiftPay(
      shift({ workOn: '2026-01-01', startMinute: 1320, endMinute: 1380 }), [{ ...hourly, baseHourlyYen: 1200 }], [policy],
    )
    expect(result).toMatchObject({
      estimatedGrossYen: 1620,
      lineItems: expect.arrayContaining([
        expect.objectContaining({ kind: 'base', amountYen: 1200 }),
        expect.objectContaining({ kind: 'night', amountYen: 300 }),
        expect.objectContaining({ kind: 'holiday', amountYen: 120 }),
      ]),
    })
  })

  it('supports daily units and adds a single holiday bonus per shift', () => {
    const daily: WageRate = { ...hourly, payType: 'daily_unit', unitYen: 3000, holidayBonusYen: 500 }
    expect(calculateShiftPay(shift({ workOn: '2026-01-11', unitCount: 2 }), [daily], [policy]))
      .toMatchObject({ estimatedGrossYen: 6500 })
    expect(calculateShiftPay(shift({ status: 'worked', unitCount: 2, lockedUnitYen: 2800 }), [daily]))
      .toMatchObject({ estimatedGrossYen: 5600 })
  })

  it('applies weekday and timeband rates by local calendar minute', () => {
    const weekday: WageRate = { ...owner, id: 'weekday', effectiveFrom: hourly.effectiveFrom,
      payType: 'weekday_hourly', weekdayRates: { 3: 1200, 4: 1400, holiday: 1600 } }
    expect(calculateShiftPay(shift({ startMinute: 1410, endMinute: 30, endDayOffset: 1 }), [weekday]))
      .toMatchObject({ estimatedGrossYen: 1300 })
    expect(calculateShiftPay(shift({ workOn: '2026-01-01' }), [weekday])).toMatchObject({ estimatedGrossYen: 1600 })

    const timeband: WageRate = { ...owner, id: 'bands', effectiveFrom: hourly.effectiveFrom, payType: 'timeband_hourly',
      timebandRates: [{ startMinute: 660, endMinute: 720, hourlyYen: 1000 }, { startMinute: 720, endMinute: 780, hourlyYen: 1200 }] }
    const across = shift({ startMinute: 660, endMinute: 780 })
    expect(calculateShiftPay(across, [timeband])).toMatchObject({ estimatedGrossYen: 2200 })
    expect(calculateShiftPay({ ...across, breakMinutes: 30 }, [timeband])).toMatchObject({ isProvisional: true })
    expect(calculateShiftPay({ ...across, endMinute: 781 }, [timeband])).toMatchObject({ error: 'MISSING_RATE' })
  })
})

describe('calculatePeriodPayroll', () => {
  it.each([
    ['per_shift', 'floor', 2082], ['per_period', 'floor', 2083],
    ['per_shift', 'round', 2084], ['per_period', 'round', 2083],
    ['per_shift', 'ceil', 2084], ['per_period', 'ceil', 2084],
  ] as const)('rounds %s with %s to %s yen', (roundingUnit, roundingMethod, estimatedGrossYen) => {
    const shifts = [shift({ endMinute: 650 }), shift({ id: 'second', startMinute: 700, endMinute: 750 })]
    const result = calculatePeriodPayroll(period, shifts, [hourly], [], { roundingUnit, roundingMethod })
    expect(result).toMatchObject({ estimatedGrossYen })
    if ('error' in result) throw new Error(result.error)
    expect(result.lineItems.reduce((sum, line) => sum + line.amountYen, 0)).toBe(estimatedGrossYen)
  })

  it('deduplicates work-day transport and clips the total across work days', () => {
    const days = Array.from({ length: 20 }, (_, index) => shift({
      id: String(index), workOn: '2026-01-' + String(index + 1).padStart(2, '0'),
    }))
    const afternoon = shift({ id: 'afternoon', startMinute: 900, endMinute: 960 })
    const workDayPolicy = { ...policy, transportUnit: 'per_work_day', transportYen: 600, transportCapYen: 10_000 } as const
    expect(calculatePeriodPayroll(period, [shift(), afternoon], [hourly], [workDayPolicy]))
      .toMatchObject({ transportYen: 600, transportCapped: false })
    expect(calculatePeriodPayroll(period, [...days, afternoon], [hourly], [workDayPolicy]))
      .toMatchObject({ transportYen: 10_000, transportCapped: true,
        lineItems: expect.arrayContaining([expect.objectContaining({ label: '交通費（上限適用）' })]),
      })
    expect(calculatePeriodPayroll(period, [shift(), afternoon], [hourly], [{ ...workDayPolicy, transportUnit: 'per_shift' }]))
      .toMatchObject({ transportYen: 1200 })
    expect(calculatePeriodPayroll(period, days, [hourly], [{ ...workDayPolicy, transportUnit: 'per_period' }]))
      .toMatchObject({ transportYen: 600 })
  })

  it('excludes cancellations and out-of-period or non-owner shifts, and exposes missing rates', () => {
    expect(calculatePeriodPayroll(period, [
      shift({ status: 'cancelled' }), shift({ userId: 'other' }), shift({ workOn: period.endsBefore }),
    ], [])).toMatchObject({ estimatedGrossYen: 0 })
    expect(calculatePeriodPayroll(period, [shift(), shift({ id: 'second' })], [])).toMatchObject({
      error: 'MISSING_RATE', missingRateShiftIds: ['second', 'shift'],
    })
  })
})

describe('payroll summaries', () => {
  it('allocates amounts to each time axis and does not multiply period totals for split receipts', () => {
    const january = { ...period, expectedPayOn: '2026-01-10', actualGrossYen: 2490, payslipNetYen: 2000,
      snapshotEstimatedGrossYen: 2200 }
    const shifts = [shift({ workOn: '2025-12-28' }), shift({ id: 'second' })]
    const receipts: PayReceipt[] = [1, 2].map((index) => ({
      userId: owner.userId, id: 'receipt-' + index, payPeriodId: period.id, paidOn: '2026-01-10',
      receivedYen: 1000, source: 'manual', confirmedAt: '2026-01-10T00:00:00Z', revision: 1,
    }))
    const summary = summarizePeriod(january, calculatePeriodPayroll(january, shifts, [hourly]), receipts)
    expect(summary).toMatchObject({ estimatedGrossYen: 2500, snapshotEstimatedGrossYen: 2200, receivedYen: 2000 })
    expect(aggregateByTimeAxis('work_month', [summary], shifts, receipts)).toMatchObject([
      { month: '2025-12', estimatedGrossYen: 1250 }, { month: '2026-01', estimatedGrossYen: 1250 },
    ])
    expect(aggregateByTimeAxis('expected_pay_month', [summary], shifts, receipts)).toMatchObject([
      { month: '2026-01', estimatedGrossYen: 2500, actualGrossYen: 2490, payslipNetYen: 2000, receivedYen: null },
    ])
    expect(aggregateByTimeAxis('paid_month', [summary], shifts, receipts)).toMatchObject([
      { month: '2026-01', receivedYen: 2000, estimatedGrossYen: null },
    ])
    expect(summarizePeriod(january, summary.payroll, [])).toMatchObject({ receivedYen: null, receiptStatus: 'unconfirmed' })
  })

  it('computes annual progress against the selected year and axis', () => {
    expect(computeAnnualTargetProgress(2026, 1_030_000, [{
      axis: 'expected_pay_month', month: '2026-02', workplaceId: 'work',
      estimatedGrossYen: 730_000, actualGrossYen: 700_000, payslipNetYen: null, receivedYen: null,
    }])).toMatchObject({ remainingYen: 300_000, actualRemainingYen: 330_000 })
  })
})
