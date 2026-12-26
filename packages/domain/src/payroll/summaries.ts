import type { AnnualTargetProgress, MonthAxisSummary, PayReceipt, PeriodSummary, Shift, TimeAxis } from '../types'

function addYen(total: number | null, amount: number | null): number | null {
  return amount === null ? total : (total ?? 0) + amount
}

export function aggregateByTimeAxis(
  axis: TimeAxis, periods: readonly PeriodSummary[], shifts: readonly Shift[], receipts: readonly PayReceipt[],
): MonthAxisSummary[] {
  const buckets = new Map<string, MonthAxisSummary>()
  const unknownEstimates = new Set<MonthAxisSummary>()
  for (const summary of periods) {
    const { period, payroll } = summary
    function bucket(date: string) {
      const month = date.slice(0, 7)
      const key = JSON.stringify([period.userId, period.workplaceId, month])
      let existing = buckets.get(key)
      if (!existing) {
        existing = {
          axis, month, workplaceId: period.workplaceId,
          estimatedGrossYen: null, actualGrossYen: null, payslipNetYen: null, receivedYen: null,
        }
        buckets.set(key, existing)
      }
      return existing
    }

    if (axis === 'expected_pay_month') {
      const month = bucket(period.expectedPayOn)
      if (summary.estimatedGrossYen === null) unknownEstimates.add(month)
      month.estimatedGrossYen = addYen(month.estimatedGrossYen, summary.estimatedGrossYen)
      month.actualGrossYen = addYen(month.actualGrossYen, summary.actualGrossYen)
      month.payslipNetYen = addYen(month.payslipNetYen, summary.payslipNetYen)
    } else if (axis === 'paid_month') {
      for (const receipt of receipts) {
        if (receipt.userId !== period.userId || receipt.payPeriodId !== period.id) continue
        const month = bucket(receipt.paidOn)
        month.receivedYen = addYen(month.receivedYen, receipt.receivedYen)
      }
    } else {
      const shiftById = new Map(shifts.filter((shift) => shift.userId === period.userId &&
        shift.workplaceId === period.workplaceId && shift.payPeriodId === period.id &&
        shift.status !== 'cancelled' && period.startsOn <= shift.workOn && shift.workOn < period.endsBefore)
        .map((shift) => [shift.id, shift]))
      for (const shift of shiftById.values()) {
        const month = bucket(shift.workOn)
        if ('error' in payroll) unknownEstimates.add(month)
        else month.estimatedGrossYen ??= 0
      }
      if ('error' in payroll) continue
      for (const line of payroll.lineItems) {
        const shift = line.shiftId === undefined ? undefined : shiftById.get(line.shiftId)
        if (!shift) continue
        const month = bucket(shift.workOn)
        month.estimatedGrossYen = addYen(month.estimatedGrossYen, line.amountYen)
      }
    }
  }

  for (const month of unknownEstimates) month.estimatedGrossYen = null
  return [...buckets.values()].sort((a, b) => a.month.localeCompare(b.month) || a.workplaceId.localeCompare(b.workplaceId))
}

export function computeAnnualTargetProgress(
  year: number, annualTargetYen: number | null, months: readonly MonthAxisSummary[],
  axis: TimeAxis = 'expected_pay_month',
): AnnualTargetProgress {
  let estimatedGrossYen: number | null = axis === 'paid_month' ? null : 0
  let actualGrossYen: number | null = null
  let receivedYen: number | null = null
  let estimateMissing = false
  for (const month of months) {
    if (month.axis !== axis || !month.month.startsWith(year + '-')) continue
    estimateMissing ||= axis !== 'paid_month' && month.estimatedGrossYen === null
    estimatedGrossYen = addYen(estimatedGrossYen, month.estimatedGrossYen)
    actualGrossYen = addYen(actualGrossYen, month.actualGrossYen)
    receivedYen = addYen(receivedYen, month.receivedYen)
  }
  if (estimateMissing) estimatedGrossYen = null
  const actual = axis === 'paid_month' ? receivedYen : actualGrossYen
  const remaining = (amount: number | null) => annualTargetYen === null || amount === null
    ? null : Math.max(0, annualTargetYen - amount)
  return {
    year, axis, annualTargetYen, estimatedGrossYen, actualGrossYen, receivedYen,
    remainingYen: remaining(estimatedGrossYen ?? (axis === 'paid_month' ? receivedYen : null)),
    actualRemainingYen: remaining(actual),
  }
}
