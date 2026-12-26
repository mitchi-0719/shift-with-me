import { addDays, MINUTES_PER_DAY, minuteInBand, parseDate } from '../dates'
import { isJapaneseHoliday } from '../holidays'
import type {
  PayLineItem, PayPeriod, PayPolicy, PayReceipt, PayrollCalculationResult, PayrollTotals, PeriodSummary,
  RoundingMethod, Shift, ShiftPayResult, WageRate, Weekday, Workplace,
} from '../types'

export { aggregateByTimeAxis, computeAnnualTargetProgress } from './summaries'

const DENOMINATOR = 6000n

type Rounding = Partial<Pick<Workplace, 'roundingMethod' | 'roundingUnit'>>
type RuleVersion = Pick<WageRate, 'id' | 'userId' | 'workplaceId' | 'effectiveFrom'>
type RawLine = Omit<PayLineItem, 'id' | 'amountYen'> & { numerator: bigint }

function selectRule<T extends RuleVersion>(shift: Shift, rules: readonly T[], lockedId?: string): T | undefined {
  let latest: T | undefined
  for (const rule of rules) {
    if (rule.userId !== shift.userId || rule.workplaceId !== shift.workplaceId) continue
    if (shift.status === 'worked' && rule.id === lockedId) return rule
    if (rule.effectiveFrom <= shift.workOn && (!latest || latest.effectiveFrom < rule.effectiveFrom)) latest = rule
  }
  return latest
}

export function resolveShiftRules(shift: Shift, wageRates: readonly WageRate[], payPolicies: readonly PayPolicy[]) {
  return {
    rate: selectRule(shift, wageRates, shift.lockedRateId),
    policy: shift.status === 'worked' && shift.lockedPolicyId === null
      ? undefined : selectRule(shift, payPolicies, shift.lockedPolicyId ?? undefined),
  }
}

function roundYen(numerator: bigint, method: RoundingMethod): bigint {
  const offset = method === 'round' ? DENOMINATOR / 2n : method === 'ceil' ? DENOMINATOR - 1n : 0n
  return (numerator + offset) / DENOMINATOR
}

function roundedLines(lines: RawLine[], method: RoundingMethod, perShift: boolean): PayLineItem[] {
  let running = 0n
  let shiftId: string | undefined
  return lines.map(({ numerator, ...line }, index) => {
    if (perShift && shiftId !== line.shiftId) running = 0n
    shiftId = line.shiftId
    const before = roundYen(running, method)
    running += numerator
    const amountYen = Number(roundYen(running, method) - before)
    if (!Number.isSafeInteger(amountYen)) throw new RangeError('Payroll amount exceeds safe integer precision')
    return { ...line, id: `${line.payPeriodId}:line:${index}`, amountYen }
  })
}

function dayDetails(date: string, policy?: PayPolicy) {
  const weekday = parseDate(date).getUTCDay() as Weekday
  const japaneseHoliday = isJapaneseHoliday(date)
  return {
    weekday, japaneseHoliday,
    holiday: policy !== undefined &&
      (policy.holidayWeekdays.includes(weekday) || (policy.includeJapaneseHolidays && japaneseHoliday)),
  }
}

function calculateRawShift(shift: Shift, rate?: WageRate, policy?: PayPolicy) {
  const lines: RawLine[] = []
  if (shift.status === 'cancelled') return lines

  const worked = shift.status === 'worked'
  const lockedHourly = worked ? shift.lockedHourlyYen : undefined
  const lockedUnit = worked ? shift.lockedUnitYen : undefined
  const start = shift.startMinute
  const end = shift.endMinute + shift.endDayOffset * MINUTES_PER_DAY
  const exactBreaks = shift.breaks ?? []
  const firstDay = dayDetails(shift.workOn, policy)
  const shiftLine = { payPeriodId: shift.payPeriodId, shiftId: shift.id }
  const unitYen = lockedUnit ?? (rate?.payType === 'daily_unit' && lockedHourly === undefined ? rate.unitYen : undefined)
  if (unitYen !== undefined) {
    lines.push({
      ...shiftLine, kind: 'base', unitYen, label: '日給・コマ給', isProvisional: false,
      numerator: BigInt(unitYen) * BigInt(shift.unitCount ?? 1) * DENOMINATOR,
    })
    if (firstDay.holiday && rate?.holidayBonusYen !== undefined) {
      lines.push({
        ...shiftLine, kind: 'holiday_bonus', unitYen: rate.holidayBonusYen,
        label: '休日加算', isProvisional: false,
        numerator: BigInt(rate.holidayBonusYen) * DENOMINATOR,
      })
    }
    return lines
  }
  if (lockedHourly === undefined && (!rate || rate.payType === 'daily_unit')) return null

  const nextDay = shift.endDayOffset ? dayDetails(addDays(shift.workOn, 1), policy) : firstDay
  const unplacedBreak = exactBreaks.length ? 0 : shift.breakMinutes
  const segments = new Set<string>()
  const byRate = new Map<string, RawLine>()
  function addMinute(kind: 'base' | 'night' | 'holiday', hourlyYen: number, percent: number, label: string) {
    const key = `${kind}:${hourlyYen}`
    const existing = byRate.get(key)
    const numerator = BigInt(hourlyYen) * BigInt(percent)
    if (existing) {
      existing.minutes = (existing.minutes ?? 0) + 1
      existing.numerator += numerator
    } else {
      byRate.set(key, {
        ...shiftLine, kind, unitYen: hourlyYen, minutes: 1, label,
        premiumPercent: kind === 'base' ? undefined : percent, numerator, isProvisional: false,
      })
    }
  }

  for (let cursor = start; cursor < end; cursor++) {
    const minute = cursor % MINUTES_PER_DAY
    const day = cursor < MINUTES_PER_DAY ? firstDay : nextDay
    const night = policy !== undefined && minuteInBand(minute, policy.nightStartMinute, policy.nightEndMinute)
    const band = rate?.payType === 'timeband_hourly'
      ? rate.timebandRates?.find((item) => minuteInBand(minute, item.startMinute, item.endMinute))
      : undefined
    const weekdayYen = rate?.payType === 'weekday_hourly'
      ? (day.japaneseHoliday ? rate.weekdayRates?.holiday : undefined) ?? rate.weekdayRates?.[day.weekday]
      : undefined
    const hourlyYen = lockedHourly ?? band?.hourlyYen ?? weekdayYen ?? rate?.baseHourlyYen
    segments.add(`${band?.startMinute}:${hourlyYen}:${night}:${day.holiday}`)

    // With only a total, treat it as a break at the end for a reproducible estimate.
    if (cursor >= end - unplacedBreak || exactBreaks.some((item) =>
      item.startMinuteFromShiftDate <= cursor && cursor < item.endMinuteFromShiftDate)) continue
    if (hourlyYen === undefined) return null
    addMinute('base', hourlyYen, 100, '基本給')
    if (night && policy.nightPremiumPercent) addMinute('night', hourlyYen, policy.nightPremiumPercent, '深夜割増')
    if (day.holiday && policy?.holidayPremiumPercent) addMinute('holiday', hourlyYen, policy.holidayPremiumPercent, '休日割増')
  }
  if (byRate.size === 0 && lockedHourly === undefined && rate?.baseHourlyYen === undefined &&
      !rate?.timebandRates?.length && !Object.values(rate?.weekdayRates ?? {}).some((value) => value !== undefined)) return null

  const isProvisional = unplacedBreak > 0 && segments.size > 1
  return [...byRate.values()].map((line) => ({ ...line, isProvisional }))
}

type ShiftPolicy = { shift: Shift; policy?: PayPolicy }

function calculateTransport(shifts: ShiftPolicy[]) {
  let remaining = Math.min(...shifts.map(({ policy }) => policy?.transportCapYen ?? Infinity))
  let capped = false
  let paidPeriod = false
  const paidDays = new Set<string>()
  const lines: RawLine[] = []
  for (const { shift, policy } of shifts) {
    if (!policy || policy.transportYen === 0) continue
    const { transportUnit } = policy
    if (transportUnit === 'per_work_day' && paidDays.has(shift.workOn)) continue
    if (transportUnit === 'per_period' && paidPeriod) continue
    if (transportUnit === 'per_work_day') paidDays.add(shift.workOn)
    if (transportUnit === 'per_period') paidPeriod = true

    const amount = Math.min(remaining, policy.transportYen)
    const clipped = amount < policy.transportYen
    remaining -= amount
    capped ||= clipped
    lines.push({
      payPeriodId: shift.payPeriodId, shiftId: shift.id, kind: 'transport', unitYen: policy.transportYen,
      numerator: BigInt(amount) * DENOMINATOR, label: clipped ? '交通費（上限適用）' : '交通費', isProvisional: false,
    })
  }
  return { lines, capped }
}

function totals(lineItems: PayLineItem[], transportCapped: boolean): PayrollTotals {
  let estimatedGrossYen = 0
  let baseMinutes = 0
  let nightMinutes = 0
  let holidayMinutes = 0
  let transportYen = 0
  for (const line of lineItems) {
    estimatedGrossYen += line.amountYen
    if (!Number.isSafeInteger(estimatedGrossYen)) throw new RangeError('Payroll total exceeds safe integer precision')
    if (line.kind === 'base') baseMinutes += line.minutes ?? 0
    if (line.kind === 'night') nightMinutes += line.minutes ?? 0
    if (line.kind === 'holiday') holidayMinutes += line.minutes ?? 0
    if (line.kind === 'transport') transportYen += line.amountYen
  }
  return {
    estimatedGrossYen, baseMinutes, nightMinutes, holidayMinutes, transportYen, transportCapped,
    lineItems, isProvisional: lineItems.some((line) => line.isProvisional),
  }
}

export function calculateShiftPay(
  shift: Shift, wageRates: readonly WageRate[], payPolicies: readonly PayPolicy[] = [], rounding: Rounding = {},
): ShiftPayResult {
  const result = calculatePayroll([shift], wageRates, payPolicies, rounding)
  return 'error' in result ? { error: result.error, shiftId: shift.id } : result
}

function calculatePayroll(
  shifts: readonly Shift[], wageRates: readonly WageRate[], payPolicies: readonly PayPolicy[], rounding: Rounding,
): PayrollCalculationResult {
  const raw: RawLine[] = []
  const eligible: ShiftPolicy[] = []
  const missingRateShiftIds: string[] = []
  const sorted = shifts.filter((shift) => shift.status !== 'cancelled').sort((a, b) =>
    a.workOn.localeCompare(b.workOn) || a.startMinute - b.startMinute || a.id.localeCompare(b.id))
  for (const shift of sorted) {
    const { rate, policy } = resolveShiftRules(shift, wageRates, payPolicies)
    const lines = calculateRawShift(shift, rate, policy)
    if (!lines) missingRateShiftIds.push(shift.id)
    else {
      raw.push(...lines)
      eligible.push({ shift, policy })
    }
  }
  const firstMissing = missingRateShiftIds[0]
  if (firstMissing !== undefined) return { error: 'MISSING_RATE', shiftId: firstMissing, missingRateShiftIds }
  const transport = calculateTransport(eligible)
  const lineItems = roundedLines(raw, rounding.roundingMethod ?? 'floor', rounding.roundingUnit !== 'per_period')
  lineItems.push(...roundedLines(transport.lines, 'floor', false).map((line, index) => ({
    ...line, id: `${line.payPeriodId}:transport:${index}`,
  })))
  return totals(lineItems, transport.capped)
}

export function calculatePeriodPayroll(
  period: Pick<PayPeriod, 'id' | 'userId' | 'workplaceId' | 'startsOn' | 'endsBefore'>,
  shifts: readonly Shift[], wageRates: readonly WageRate[], payPolicies: readonly PayPolicy[] = [], rounding: Rounding = {},
): PayrollCalculationResult {
  return calculatePayroll(shifts.filter((shift) => shift.payPeriodId === period.id &&
    shift.userId === period.userId && shift.workplaceId === period.workplaceId &&
    period.startsOn <= shift.workOn && shift.workOn < period.endsBefore), wageRates, payPolicies, rounding)
}

export function summarizePeriod(
  period: PayPeriod, payroll: PayrollCalculationResult, receipts: readonly PayReceipt[],
): PeriodSummary {
  const received = receipts.filter((item) => item.userId === period.userId && item.payPeriodId === period.id)
  return {
    period, payroll, estimatedGrossYen: 'error' in payroll ? null : payroll.estimatedGrossYen,
    actualGrossYen: period.actualGrossYen ?? null, payslipNetYen: period.payslipNetYen ?? null,
    snapshotEstimatedGrossYen: period.snapshotEstimatedGrossYen ?? null,
    receivedYen: received.length ? received.reduce((total, receipt) => total + receipt.receivedYen, 0) : null,
    receiptStatus: received.length ? 'confirmed' : 'unconfirmed',
  }
}
