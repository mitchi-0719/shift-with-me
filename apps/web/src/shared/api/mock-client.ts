import {
  aggregateByTimeAxis, annualTargetSchema, bulkCreateShiftsSchema, calculatePeriodPayroll, calculateShiftPay,
  computeAnnualTargetProgress, createGoogleCalendarSchema, createShiftSchema, createShiftSeriesSchema,
  createWorkplaceSchema, detectShiftConflicts,
  expandSeriesDates, payPolicySchema, previewSeriesChange, registerPayslipSchema, registerReceiptSchema, seriesChangeSchema,
  summarizePeriod, updateShiftSchema, updateWorkplaceSchema, wageRateSchema,
} from '@shiftwithme/domain'
import type {
  CalendarConnection, GoogleCalendarItem, PayPeriod, PayPolicy, PayReceipt, SeriesChangePreview, Shift, ShiftSeries,
  TimeAxis, WageRate, Workplace,
} from '@shiftwithme/domain'
import { ApiError, ConflictError } from './errors'
import type {
  BulkShiftPreview, DataExport, ReceiptMatchInput, ShiftFilters, ShiftWithMeApiClient,
} from './client'
import type {
  BulkCreateShiftsInput, CreateShiftInput, CreateShiftSeriesInput, CreateWorkplaceInput, PayPolicyInput,
  RegisterPayslipInput, RegisterReceiptInput, SeriesChangeInput, UpdateShiftInput, UpdateWorkplaceInput, WageRateInput,
} from '@shiftwithme/domain'
import { createMockSeed, DEMO_USER_ID, getOrCreatePayPeriod, lockShiftRules } from './mock-seed'
import type { DemoUserData } from './mock-seed'

const STORAGE_KEY = 'shift-with-me:demo:v2'
type StorageBackend = Pick<Storage, 'getItem' | 'setItem'>
type ParsedShift = ReturnType<typeof createShiftSchema.parse>

function defaultStorage(): StorageBackend {
  if (typeof window !== 'undefined') return window.localStorage
  const memory = new Map<string, string>()
  return {
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => { memory.set(key, value) },
  }
}

const now = () => new Date().toISOString()
const newId = () => globalThis.crypto.randomUUID()

function owned<T extends { id: string; userId: string }>(data: DemoUserData, rows: T[], id: string): T {
  const row = rows.find((item) => item.id === id && item.userId === data.profile.id)
  if (!row) throw new ApiError('NOT_FOUND', 404)
  return row
}

function checkRevision(record: { revision: number }, expected: number | undefined) {
  if (record.revision !== expected) throw new ConflictError()
}

function assertAvailable(workplace: Workplace) {
  if (workplace.archivedAt) throw new ApiError('WORKPLACE_ARCHIVED', 422)
}

function checkConflicts(candidate: ParsedShift | Shift, shifts: readonly (Shift | ParsedShift)[], allowPartial: boolean) {
  const conflicts = detectShiftConflicts(candidate, shifts)
  if (conflicts.exact.length) throw new ConflictError('EXACT_SHIFT_CONFLICT')
  if (!allowPartial && conflicts.partial.length) throw new ConflictError('PARTIAL_SHIFT_CONFLICT')
}

function updatePattern(data: DemoUserData, shift: Shift) {
  const { workplaceId, userId, startMinute, endMinute, endDayOffset, breakMinutes, unitCount } = shift
  const timing = { startMinute, endMinute, endDayOffset, breakMinutes, unitCount }
  const existing = data.shiftPatterns.find((item) => item.userId === userId && item.workplaceId === workplaceId &&
    item.startMinute === startMinute && item.endMinute === endMinute && item.endDayOffset === endDayOffset &&
    item.breakMinutes === breakMinutes && item.unitCount === unitCount)
  if (existing) existing.lastUsedAt = now()
  else data.shiftPatterns.push({
    ...timing, id: newId(), userId, workplaceId, label: owned(data, data.workplaces, workplaceId).name,
    lastUsedAt: now(), pinnedAt: null,
  })
}

function normalizeShift(input: CreateShiftInput): ParsedShift {
  const parsed = createShiftSchema.parse(input)
  if (parsed.breaks.length) parsed.breakMinutes = parsed.breaks.reduce((total, interval) =>
    total + interval.endMinuteFromShiftDate - interval.startMinuteFromShiftDate, 0)
  return parsed
}

function summary(data: DemoUserData, period: PayPeriod, shifts: readonly Shift[] = data.shifts) {
  const workplace = owned(data, data.workplaces, period.workplaceId)
  return summarizePeriod(period, calculatePeriodPayroll(period, shifts, data.wageRates, data.payPolicies, workplace),
    data.payReceipts)
}

function createShiftInData(
  data: DemoUserData, fields: ParsedShift, allowPartial: boolean, series?: ShiftSeries,
): Shift {
  const workplace = owned(data, data.workplaces, fields.workplaceId)
  assertAvailable(workplace)
  checkConflicts(fields, data.shifts, allowPartial)
  const period = getOrCreatePayPeriod(data, workplace, fields.workOn)
  let shift: Shift = {
    ...fields, id: newId(), userId: data.profile.id, payPeriodId: period.id,
    seriesId: series?.id, originalLocalDate: series ? fields.workOn : undefined, exceptionState: 'none', revision: 1,
  }
  if (shift.status === 'worked') shift = applyShiftLock(data, shift)
  data.shifts.push(shift)
  updatePattern(data, shift)
  return shift
}

function applyShiftLock(data: DemoUserData, shift: Shift): Shift {
  if ('error' in calculateShiftPay(shift, data.wageRates, data.payPolicies)) throw new ApiError('MISSING_RATE', 422)
  return lockShiftRules(data, shift)
}

function updateShiftInData(data: DemoUserData, previous: Shift, fields: ParsedShift, allowPartial: boolean): Shift {
  const workplace = owned(data, data.workplaces, fields.workplaceId)
  const moved = previous.workplaceId !== workplace.id
  if (moved) assertAvailable(workplace)
  checkConflicts({ ...fields, id: previous.id, userId: data.profile.id }, data.shifts, allowPartial)
  const period = getOrCreatePayPeriod(data, workplace, fields.workOn)
  let shift: Shift = { ...previous, ...fields, payPeriodId: period.id, revision: previous.revision + 1 }
  if (previous.seriesId) {
    shift.exceptionState = moved ? 'detached' : shift.status === 'cancelled' ? 'cancelled' : 'modified'
    if (moved) shift.seriesId = undefined
  }
  if (moved || shift.status === 'scheduled') {
    shift.lockedHourlyYen = undefined
    shift.lockedUnitYen = undefined
    shift.lockedRateId = undefined
    shift.lockedPolicyId = undefined
  }
  if (shift.status === 'worked' && (moved || !shift.lockedRateId)) shift = applyShiftLock(data, shift)
  if (shift.status === 'worked' && 'error' in calculateShiftPay(shift, data.wageRates, data.payPolicies)) {
    throw new ApiError('MISSING_RATE', 422)
  }
  data.shifts[data.shifts.indexOf(previous)] = shift
  return shift
}

function markCalendarDirty(data: DemoUserData, count = 1) {
  if (data.calendarConnection.status !== 'disconnected') data.calendarConnection.unsyncedCount += count
}

function setSelectedCalendar(connection: CalendarConnection, calendar: GoogleCalendarItem) {
  return Object.assign(connection, {
    calendarId: calendar.id,
    calendarName: calendar.summary,
    selectedCalendarId: calendar.id,
    selectedCalendarName: calendar.summary,
    selectedCalendarColor: calendar.backgroundColor,
  })
}

function seriesPreview(data: DemoUserData, shiftId: string, input: SeriesChangeInput): SeriesChangePreview {
  const { scope, change } = seriesChangeSchema.parse(input)
  const selectedShift = owned(data, data.shifts, shiftId)
  if (!selectedShift.seriesId) throw new ApiError('SHIFT_HAS_NO_SERIES', 422)
  const preview = previewSeriesChange({
    series: data.shiftSeries, shifts: data.shifts, selectedShift, scope, change,
    estimate: (shifts) => {
      let result = 0
      for (const periodId of new Set(shifts.map((shift) => shift.payPeriodId))) {
        const period = owned(data, data.payPeriods, periodId)
        const amount = summary(data, period, shifts).estimatedGrossYen
        if (amount === null) return null
        result += amount
      }
      return result
    },
  })
  for (const shift of preview.changedShifts) normalizeShift(shift)
  return preview
}

function updateSeriesTiming(data: DemoUserData, selected: Shift, changes: readonly Shift[], scope: SeriesChangeInput['scope']) {
  if (scope === 'this_only') return
  const splitAt = selected.originalLocalDate ?? selected.workOn
  const seriesIds = new Set(changes.flatMap((shift) => shift.seriesId ? [shift.seriesId] : []))
  for (const id of seriesIds) {
    const series = owned(data, data.shiftSeries, id)
    const sample = changes.find((shift) => shift.seriesId === id)
    if (!sample) continue
    const { startMinute, endMinute, endDayOffset, breakMinutes, unitCount } = sample
    const timing = { startMinute, endMinute, endDayOffset, breakMinutes, unitCount }
    if (scope === 'this_and_following' && series.id === selected.seriesId && series.startOn < splitAt) {
      const dates = expandSeriesDates(series)
      if ('error' in dates) throw new ApiError(dates.error, 422)
      const beforeCount = dates.dates.filter((date) => date < splitAt).length
      const afterCount = dates.dates.length - beforeCount
      if (!beforeCount || !afterCount) continue
      const following: ShiftSeries = {
        ...series, ...timing, id: newId(), splitFromId: series.id, startOn: splitAt,
        occurrencesCount: afterCount, endOn: undefined, revision: 1,
      }
      series.occurrencesCount = beforeCount
      series.endOn = undefined
      series.revision++
      data.shiftSeries.push(following)
      for (const shift of changes) {
        if (shift.seriesId === series.id) shift.seriesId = following.id
      }
    } else {
      Object.assign(series, timing, { revision: series.revision + 1 })
    }
  }
}

function checkReceiptIdentity(data: DemoUserData, candidate: PayReceipt) {
  if (!candidate.externalTransactionId) return
  // Evidence on either receipt path comes from the same Muse/ME transaction namespace.
  if (data.payReceipts.some((item) => item.id !== candidate.id &&
    item.userId === candidate.userId &&
    item.sourceAccountRef === candidate.sourceAccountRef && item.externalTransactionId === candidate.externalTransactionId)) {
    throw new ConflictError('DUPLICATE_EXTERNAL_RECEIPT')
  }
}

export class MockApiClient implements ShiftWithMeApiClient {
  constructor(private readonly storage: StorageBackend = defaultStorage()) {}

  private current(): DemoUserData {
    const saved = this.storage.getItem(STORAGE_KEY)
    if (saved) {
      try {
        const state = JSON.parse(saved)
        // Older stores kept profiles in an array. Retain the primary profile and its records.
        const data: DemoUserData | undefined = Array.isArray(state)
          ? state.find((user) => user?.profile?.id === DEMO_USER_ID) : state
        if (data?.profile?.id === DEMO_USER_ID && data.settings?.userId === DEMO_USER_ID &&
          data.calendarConnection?.userId === DEMO_USER_ID) {
          const collections = ['workplaces', 'wageRates', 'payPolicies', 'shifts', 'shiftPatterns', 'shiftSeries',
            'payPeriods', 'payReceipts', 'receiptCandidates', 'mcpConnections'] as const
          for (const key of collections) {
            Object.assign(data, { [key]: data[key].filter((row) => row?.userId === DEMO_USER_ID) })
          }
          return data
        }
      } catch {
        // Recover a corrupted demo store by loading the seed.
      }
    }
    return createMockSeed()
  }

  private async writeLock<T>(operation: () => T): Promise<T> {
    if (typeof navigator !== 'undefined' && navigator.locks) {
      return navigator.locks.request(STORAGE_KEY, () => operation())
    }
    return operation()
  }

  private async mutate<T>(operation: (data: DemoUserData) => T): Promise<T> {
    return this.writeLock(() => {
      const data = this.current()
      const result = operation(data)
      this.storage.setItem(STORAGE_KEY, JSON.stringify(data))
      return result
    })
  }

  async getCurrentUser() { return this.current().profile }

  async resetDemoData() {
    await this.writeLock(() => {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(createMockSeed()))
    })
  }

  async getUserSettings() { return this.current().settings }

  async setAnnualTarget(annualTargetYen: number | null) {
    return this.mutate((data) => {
      data.settings = { ...annualTargetSchema.parse({ annualTargetYen }), userId: data.profile.id }
      return data.settings
    })
  }

  async listWorkplaces() { return this.current().workplaces }

  async getWorkplace(id: string) {
    const data = this.current()
    return owned(data, data.workplaces, id)
  }

  async createWorkplace(input: CreateWorkplaceInput) {
    return this.mutate((data) => {
      const workplace: Workplace = {
        ...createWorkplaceSchema.parse(input), id: newId(), userId: data.profile.id, archivedAt: null, revision: 1,
      }
      data.workplaces.push(workplace)
      return workplace
    })
  }

  async updateWorkplace(id: string, input: UpdateWorkplaceInput) {
    return this.mutate((data) => {
      const workplace = owned(data, data.workplaces, id)
      const {
        revision, colorSyncMode = workplace.colorSyncMode, googleEventColorId = workplace.googleEventColorId, ...changes
      } = updateWorkplaceSchema.parse(input)
      checkRevision(workplace, revision)
      const fields = createWorkplaceSchema.parse({ ...workplace, ...changes, colorSyncMode, googleEventColorId })
      Object.assign(workplace, fields, { revision: workplace.revision + 1 })
      return workplace
    })
  }

  async archiveWorkplace(id: string, revision: number, archived = true) {
    return this.mutate((data) => {
      const workplace = owned(data, data.workplaces, id)
      checkRevision(workplace, revision)
      workplace.archivedAt = archived ? now() : null
      workplace.revision++
      return workplace
    })
  }

  async listWageRates(workplaceId: string) {
    const data = this.current()
    owned(data, data.workplaces, workplaceId)
    return data.wageRates.filter((rule) => rule.userId === data.profile.id && rule.workplaceId === workplaceId)
      .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
  }

  async createWageRate(input: WageRateInput) {
    return this.mutate((data) => {
      const fields = wageRateSchema.parse(input)
      owned(data, data.workplaces, fields.workplaceId)
      if (data.wageRates.some((rule) => rule.userId === data.profile.id &&
        rule.workplaceId === fields.workplaceId && rule.effectiveFrom === fields.effectiveFrom)) {
        throw new ConflictError('DUPLICATE_WAGE_RATE_DATE')
      }
      const wageRate: WageRate = { ...fields, id: newId(), userId: data.profile.id }
      data.wageRates.push(wageRate)
      return wageRate
    })
  }

  async listPayPolicies(workplaceId: string) {
    const data = this.current()
    owned(data, data.workplaces, workplaceId)
    return data.payPolicies.filter((rule) => rule.userId === data.profile.id && rule.workplaceId === workplaceId)
      .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
  }

  async createPayPolicy(input: PayPolicyInput) {
    return this.mutate((data) => {
      const fields = payPolicySchema.parse(input)
      owned(data, data.workplaces, fields.workplaceId)
      if (data.payPolicies.some((rule) => rule.userId === data.profile.id &&
        rule.workplaceId === fields.workplaceId && rule.effectiveFrom === fields.effectiveFrom)) {
        throw new ConflictError('DUPLICATE_PAY_POLICY_DATE')
      }
      const policy: PayPolicy = { ...fields, id: newId(), userId: data.profile.id }
      data.payPolicies.push(policy)
      return policy
    })
  }

  async listShifts({ workplaceId, startsOn, endsBefore }: ShiftFilters = {}) {
    const data = this.current()
    if (workplaceId !== undefined) owned(data, data.workplaces, workplaceId)
    return data.shifts.filter((shift) => shift.userId === data.profile.id &&
      (workplaceId === undefined || shift.workplaceId === workplaceId) &&
      (startsOn === undefined || shift.workOn >= startsOn) && (endsBefore === undefined || shift.workOn < endsBefore))
      .sort((a, b) => a.workOn.localeCompare(b.workOn) || a.startMinute - b.startMinute)
  }

  async getShift(id: string) {
    const data = this.current()
    return owned(data, data.shifts, id)
  }

  async createShift(input: CreateShiftInput, allowPartialOverlap = false) {
    return this.mutate((data) => {
      const shift = createShiftInData(data, normalizeShift(input), allowPartialOverlap)
      markCalendarDirty(data)
      return shift
    })
  }

  async updateShift(id: string, input: UpdateShiftInput, allowPartialOverlap = false) {
    return this.mutate((data) => {
      const previous = owned(data, data.shifts, id)
      const {
        revision, colorSyncMode = previous.colorSyncMode, googleEventColorId = previous.googleEventColorId,
        appColor = previous.appColor, ...parsed
      } = updateShiftSchema.parse(input)
      checkRevision(previous, revision)
      const fields = normalizeShift({ ...parsed, colorSyncMode, googleEventColorId, appColor })
      const shift = updateShiftInData(data, previous, fields, allowPartialOverlap)
      markCalendarDirty(data)
      return shift
    })
  }

  async cancelShift(id: string, revision: number) {
    return this.mutate((data) => {
      const previous = owned(data, data.shifts, id)
      checkRevision(previous, revision)
      const shift = updateShiftInData(data, previous, normalizeShift({ ...previous, status: 'cancelled' }), true)
      markCalendarDirty(data)
      return shift
    })
  }

  async deleteShift(id: string, revision: number) {
    await this.mutate((data) => {
      const shift = owned(data, data.shifts, id)
      checkRevision(shift, revision)
      if (shift.seriesId) {
        updateShiftInData(data, shift, normalizeShift({ ...shift, status: 'cancelled' }), true)
      } else {
        data.shifts.splice(data.shifts.indexOf(shift), 1)
      }
      markCalendarDirty(data)
    })
  }

  async listShiftPatterns(workplaceId?: string) {
    const data = this.current()
    if (workplaceId !== undefined) owned(data, data.workplaces, workplaceId)
    return data.shiftPatterns.filter((item) => item.userId === data.profile.id &&
      (workplaceId === undefined || item.workplaceId === workplaceId))
      .sort((a, b) => Number(b.pinnedAt !== null) - Number(a.pinnedAt !== null) || b.lastUsedAt.localeCompare(a.lastUsedAt))
  }

  async pinShiftPattern(id: string, pinned: boolean) {
    return this.mutate((data) => {
      const pattern = owned(data, data.shiftPatterns, id)
      pattern.pinnedAt = pinned ? now() : null
      return pattern
    })
  }

  async deleteShiftPattern(id: string) {
    await this.mutate((data) => {
      const pattern = owned(data, data.shiftPatterns, id)
      data.shiftPatterns.splice(data.shiftPatterns.indexOf(pattern), 1)
    })
  }

  private bulkPreview(data: DemoUserData, input: BulkCreateShiftsInput) {
    const { shifts, allowPartialOverlap } = bulkCreateShiftsSchema.parse(input)
    const accepted: ParsedShift[] = []
    const rows = shifts.map((fields) => {
      assertAvailable(owned(data, data.workplaces, fields.workplaceId))
      const shift = normalizeShift(fields)
      const conflicts = detectShiftConflicts(shift, [...data.shifts, ...accepted])
      const exact = conflicts.exact.length > 0
      const partial = conflicts.partial.length > 0
      if (!exact && (!partial || allowPartialOverlap)) accepted.push(shift)
      return { shift, exact, partial }
    })
    return { rows, accepted, allowPartialOverlap }
  }

  async previewBulkCreateShifts(input: BulkCreateShiftsInput): Promise<BulkShiftPreview> {
    const { rows, accepted } = this.bulkPreview(this.current(), input)
    return { rows, eligibleCount: accepted.length }
  }

  async bulkCreateShifts(input: BulkCreateShiftsInput) {
    return this.mutate((data) => {
      const { accepted, allowPartialOverlap } = this.bulkPreview(data, input)
      const shifts = accepted.map((shift) => createShiftInData(data, shift, allowPartialOverlap))
      markCalendarDirty(data, shifts.length)
      return shifts
    })
  }

  async listShiftSeries(workplaceId?: string) {
    const data = this.current()
    if (workplaceId !== undefined) owned(data, data.workplaces, workplaceId)
    return data.shiftSeries.filter((item) => item.userId === data.profile.id &&
      (workplaceId === undefined || item.workplaceId === workplaceId))
  }

  async createShiftSeries(input: CreateShiftSeriesInput, allowPartialOverlap = false) {
    return this.mutate((data) => {
      const fields = createShiftSeriesSchema.parse(input)
      assertAvailable(owned(data, data.workplaces, fields.workplaceId))
      const result = expandSeriesDates(fields)
      if ('error' in result) throw new ApiError(result.error, 422)
      const id = newId()
      const series: ShiftSeries = { ...fields, id, userId: data.profile.id, seriesGroupId: id, revision: 1 }
      for (const workOn of result.dates) {
        createShiftInData(data, normalizeShift({ ...fields, workOn }), allowPartialOverlap, series)
      }
      data.shiftSeries.push(series)
      markCalendarDirty(data, result.dates.length)
      return series
    })
  }

  async previewSeriesChange(shiftId: string, input: SeriesChangeInput) {
    return seriesPreview(this.current(), shiftId, input)
  }

  async applySeriesChange(shiftId: string, input: SeriesChangeInput, revisions: Readonly<Record<string, number>>,
    allowPartialOverlap = false) {
    return this.mutate((data) => {
      const selected = owned(data, data.shifts, shiftId)
      checkRevision(selected, revisions[selected.id])
      const { changedShifts } = seriesPreview(data, shiftId, input)
      const ids = new Set(changedShifts.map((shift) => shift.id))
      for (const id of Object.keys(revisions)) {
        if (id !== selected.id && !ids.has(id)) throw new ConflictError()
      }
      const unaffected = data.shifts.filter((shift) => !ids.has(shift.id))
      const updated: Shift[] = []
      for (const shift of changedShifts) {
        checkRevision(shift, revisions[shift.id])
        const fields = normalizeShift(shift)
        let candidate = { ...shift, ...fields, revision: shift.revision + 1 }
        if (candidate.status === 'scheduled') {
          candidate.lockedRateId = undefined
          candidate.lockedPolicyId = undefined
          candidate.lockedHourlyYen = undefined
          candidate.lockedUnitYen = undefined
        }
        if (candidate.status === 'worked' && !candidate.lockedRateId) candidate = applyShiftLock(data, candidate)
        if (candidate.status === 'worked' && 'error' in calculateShiftPay(candidate, data.wageRates, data.payPolicies)) {
          throw new ApiError('MISSING_RATE', 422)
        }
        checkConflicts(candidate, [...unaffected, ...updated], allowPartialOverlap)
        updated.push(candidate)
      }
      const byId = new Map(updated.map((shift) => [shift.id, shift]))
      data.shifts = data.shifts.map((shift) => byId.get(shift.id) ?? shift)
      updateSeriesTiming(data, selected, updated, input.scope)
      markCalendarDirty(data, updated.length)
      return updated
    })
  }

  async listPayPeriods(workplaceId?: string) {
    const data = this.current()
    if (workplaceId !== undefined) owned(data, data.workplaces, workplaceId)
    return data.payPeriods.filter((period) => period.userId === data.profile.id &&
      (workplaceId === undefined || period.workplaceId === workplaceId))
      .sort((a, b) => a.expectedPayOn.localeCompare(b.expectedPayOn))
      .map((period) => summary(data, period))
  }

  async getPayPeriod(id: string) {
    const data = this.current()
    return summary(data, owned(data, data.payPeriods, id))
  }

  async registerPayslip(id: string, input: RegisterPayslipInput) {
    return this.mutate((data) => {
      const period = owned(data, data.payPeriods, id)
      const { revision, actualGrossYen, payslipNetYen } = registerPayslipSchema.parse(input)
      checkRevision(period, revision)
      const current = summary(data, period)
      if (actualGrossYen !== undefined) period.actualGrossYen = actualGrossYen
      if (payslipNetYen !== undefined) period.payslipNetYen = payslipNetYen
      period.snapshotEstimatedGrossYen = current.estimatedGrossYen
      period.snapshotTakenAt = now()
      period.revision++
      return summarizePeriod(period, current.payroll, data.payReceipts)
    })
  }

  async listPayReceipts(payPeriodId?: string) {
    const data = this.current()
    if (payPeriodId !== undefined) owned(data, data.payPeriods, payPeriodId)
    return data.payReceipts.filter((receipt) => receipt.userId === data.profile.id &&
      (payPeriodId === undefined || receipt.payPeriodId === payPeriodId))
      .sort((a, b) => b.paidOn.localeCompare(a.paidOn))
  }

  async registerReceipt(input: RegisterReceiptInput) {
    return this.mutate((data) => {
      const fields = registerReceiptSchema.parse(input)
      owned(data, data.payPeriods, fields.payPeriodId)
      const receipt: PayReceipt = {
        ...fields, id: newId(), userId: data.profile.id, source: 'manual', confirmedAt: now(), revision: 1,
      }
      data.payReceipts.push(receipt)
      return receipt
    })
  }

  async updateReceipt(id: string, revision: number, input: RegisterReceiptInput) {
    return this.mutate((data) => {
      const receipt = owned(data, data.payReceipts, id)
      checkRevision(receipt, revision)
      const fields = registerReceiptSchema.parse(input)
      owned(data, data.payPeriods, fields.payPeriodId)
      // A linked row must continue to describe the same bank transaction.
      if (receipt.externalTransactionId && (fields.paidOn !== receipt.paidOn || fields.receivedYen !== receipt.receivedYen ||
        fields.payPeriodId !== receipt.payPeriodId)) throw new ConflictError('RECEIPT_ALREADY_LINKED')
      Object.assign(receipt, fields, { revision: receipt.revision + 1 })
      return receipt
    })
  }

  async deleteReceipt(id: string, revision: number) {
    await this.mutate((data) => {
      const receipt = owned(data, data.payReceipts, id)
      checkRevision(receipt, revision)
      for (const candidate of data.receiptCandidates) {
        if (candidate.matchedReceiptId === id) {
          candidate.matchedReceiptId = undefined
          if (candidate.status === 'linked' || candidate.status === 'accepted') candidate.status = 'pending'
        }
      }
      data.payReceipts.splice(data.payReceipts.indexOf(receipt), 1)
    })
  }

  async getMonthSummaries(axis: TimeAxis, year?: number) {
    const data = this.current()
    const periods = data.payPeriods.filter((period) => period.userId === data.profile.id)
    return aggregateByTimeAxis(axis, periods.map((period) => summary(data, period)), data.shifts, data.payReceipts)
      .filter((month) => year === undefined || month.month.startsWith(String(year).padStart(4, '0') + '-'))
  }

  async getAnnualTargetProgress(year: number, axis: TimeAxis = 'expected_pay_month') {
    const target = this.current().settings.annualTargetYen
    return computeAnnualTargetProgress(year, target, await this.getMonthSummaries(axis, year), axis)
  }

  async listReceiptCandidates() { return this.current().receiptCandidates }

  async confirmReceiptCandidate(id: string, input: ReceiptMatchInput) {
    return this.mutate((data) => {
      const candidate = owned(data, data.receiptCandidates, id)
      const period = owned(data, data.payPeriods, input.payPeriodId)
      if (candidate.status === 'linked' || candidate.status === 'accepted') {
        const existing = owned(data, data.payReceipts, candidate.matchedReceiptId ?? '')
        const sameAction = candidate.status === 'linked' ? existing.id === input.receiptId : input.receiptId === undefined
        if (sameAction && period.id === existing.payPeriodId) return existing
      }
      if (candidate.status !== 'pending') throw new ConflictError('RECEIPT_CANDIDATE_ALREADY_RESOLVED')
      const evidence = { sourceAccountRef: candidate.sourceAccountRef, externalTransactionId: candidate.externalTransactionId }
      if (input.receiptId !== undefined) {
        const receipt = owned(data, data.payReceipts, input.receiptId)
        checkRevision(receipt, input.receiptRevision)
        if (receipt.source !== 'manual' || receipt.payPeriodId !== period.id ||
          receipt.paidOn !== candidate.paidOn || receipt.receivedYen !== candidate.receivedYen ||
          receipt.externalTransactionId !== undefined) throw new ConflictError('RECEIPT_MISMATCH')
        checkReceiptIdentity(data, { ...receipt, ...evidence })
        Object.assign(receipt, evidence, { revision: receipt.revision + 1 })
        candidate.matchedReceiptId = receipt.id
        candidate.status = 'linked'
        return receipt
      }
      const receipt: PayReceipt = {
        id: newId(), userId: data.profile.id, payPeriodId: period.id, paidOn: candidate.paidOn,
        receivedYen: candidate.receivedYen, source: 'muse_me', ...evidence, payerLabel: candidate.payerLabel,
        confirmedAt: now(), revision: 1,
      }
      checkReceiptIdentity(data, receipt)
      data.payReceipts.push(receipt)
      candidate.matchedReceiptId = receipt.id
      candidate.status = 'accepted'
      return receipt
    })
  }

  async skipReceiptCandidate(id: string) {
    return this.mutate((data) => {
      const candidate = owned(data, data.receiptCandidates, id)
      if (candidate.status !== 'pending') throw new ConflictError('RECEIPT_CANDIDATE_ALREADY_RESOLVED')
      candidate.status = 'skipped'
      return candidate
    })
  }

  async getCalendarConnection() { return this.current().calendarConnection }

  async setCalendarConnected(connected: boolean) {
    return this.mutate((data) => {
      const calendar = data.calendarConnection
      calendar.status = connected ? 'connected' : 'disconnected'
      if (connected) {
        let selected = calendar.availableCalendars.find(({ id }) => id === calendar.selectedCalendarId)
          ?? calendar.availableCalendars[0]
        if (!selected) {
          selected = { id: newId(), summary: calendar.calendarName, backgroundColor: '#039be5', isAppCreated: true }
          calendar.availableCalendars.push(selected)
        }
        setSelectedCalendar(calendar, selected)
      } else {
        calendar.calendarId = undefined
      }
      calendar.lastErrorCode = undefined
      calendar.lastSyncedAt = connected ? now() : undefined
      calendar.unsyncedCount = 0
      return calendar
    })
  }

  async selectCalendar(calendarId: string) {
    return this.mutate((data) => {
      const connection = data.calendarConnection
      if (connection.status !== 'connected') throw new ApiError('CALENDAR_NOT_CONNECTED', 422)
      const calendar = connection.availableCalendars.find(({ id }) => id === calendarId)
      if (!calendar) throw new ApiError('NOT_FOUND', 404)
      return setSelectedCalendar(connection, calendar)
    })
  }

  async createGoogleCalendar(input: { summary: string; backgroundColor: string }) {
    return this.mutate((data) => {
      const connection = data.calendarConnection
      if (connection.status !== 'connected') throw new ApiError('CALENDAR_NOT_CONNECTED', 422)
      const calendar = { ...createGoogleCalendarSchema.parse(input), id: newId(), isAppCreated: true }
      connection.availableCalendars.push(calendar)
      return setSelectedCalendar(connection, calendar)
    })
  }

  async retryCalendarSync() {
    return this.mutate((data) => {
      const calendar = data.calendarConnection
      if (calendar.status !== 'connected') throw new ApiError('CALENDAR_NOT_CONNECTED', 422)
      calendar.lastSyncedAt = now()
      calendar.unsyncedCount = 0
      calendar.lastErrorCode = undefined
      return calendar
    })
  }

  async listMcpConnections() { return this.current().mcpConnections }

  async disableMcpConnection(id: string) {
    return this.mutate((data) => {
      const connection = owned(data, data.mcpConnections, id)
      connection.disabledAt ??= now()
      return connection
    })
  }

  async exportData(format: 'json' | 'csv'): Promise<DataExport> {
    return exportDemoData(this.current(), format)
  }
}

function exportDemoData(data: DemoUserData, format: 'json' | 'csv'): DataExport {
  const userId = data.profile.id
  const workplaces = data.workplaces.filter((row) => row.userId === userId).map(({
    id, name, color, colorSyncMode, googleEventColorId, timezone, cutoffDay, payDay, payMonthOffset, roundingUnit, roundingMethod, paydayAdjustment,
    archivedAt, revision,
  }) => ({
    id, name, color, colorSyncMode, googleEventColorId, timezone, cutoffDay, payDay, payMonthOffset, roundingUnit, roundingMethod, paydayAdjustment,
    archivedAt, revision,
  }))
  const shifts = data.shifts.filter((row) => row.userId === userId).map(({
    id, workplaceId, payPeriodId, workOn, startMinute, endMinute, endDayOffset, breakMinutes, breaks, unitCount,
    status, note, colorSyncMode, googleEventColorId, appColor, revision, seriesId, originalLocalDate, exceptionState, lockedRateId, lockedHourlyYen, lockedUnitYen,
  }) => ({
    id, workplaceId, payPeriodId, workOn, startMinute, endMinute, endDayOffset, breakMinutes,
    breaks: breaks.map(({ id, startMinuteFromShiftDate, endMinuteFromShiftDate }) =>
      ({ id, startMinuteFromShiftDate, endMinuteFromShiftDate })),
    unitCount, status, note, colorSyncMode, googleEventColorId, appColor, revision, seriesId, originalLocalDate, exceptionState, lockedRateId, lockedHourlyYen, lockedUnitYen,
  }))
  const payPeriods = data.payPeriods.filter((row) => row.userId === userId).map(({
    id, workplaceId, startsOn, endsBefore, expectedPayOn, actualGrossYen, payslipNetYen,
    snapshotEstimatedGrossYen, snapshotTakenAt, revision,
  }) => ({
    id, workplaceId, startsOn, endsBefore, expectedPayOn, actualGrossYen, payslipNetYen,
    snapshotEstimatedGrossYen, snapshotTakenAt, revision,
  }))
  const payReceipts = data.payReceipts.filter((row) => row.userId === userId).map(({
    id, payPeriodId, paidOn, receivedYen, source, payerLabel, note, confirmedAt, revision,
  }) => ({ id, payPeriodId, paidOn, receivedYen, source, payerLabel, note, confirmedAt, revision }))
  const tables = { workplaces, shifts, payPeriods, payReceipts }

  if (format === 'json') {
    return {
      filename: 'shift-with-me.json', contentType: 'application/json',
      content: JSON.stringify(tables, null, 2),
    }
  }

  const columns = [...new Set(Object.values(tables).flatMap((rows) => rows.flatMap((row) => Object.keys(row))))]
  const csvCell = (value: unknown) => {
    const raw = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value)
    const escaped = typeof value === 'string' && /^\s*[=+\-@]/.test(raw) ? "'" + raw : raw
    return '"' + escaped.replaceAll('"', '""') + '"'
  }
  const lines = [
    ['recordType', ...columns].map(csvCell).join(','),
    ...Object.entries(tables).flatMap(([table, rows]) => rows.map((row: Record<string, unknown>) =>
      [table, ...columns.map((column) => row[column])].map(csvCell).join(','))),
  ]
  return { filename: 'shift-with-me.csv', contentType: 'text/csv;charset=utf-8', content: lines.join('\r\n') }
}
