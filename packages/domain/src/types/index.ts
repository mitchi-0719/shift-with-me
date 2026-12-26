import type { ColorSyncMode } from '../colors'

export interface UserProfile {
  id: string
  name: string
  email?: string
  image?: string
}

export interface UserSettings {
  userId: string
  annualTargetYen: number | null
}

export type PayType = 'base_hourly' | 'weekday_hourly' | 'timeband_hourly' | 'daily_unit'
export type RoundingUnit = 'per_shift' | 'per_period'
export type RoundingMethod = 'floor' | 'round' | 'ceil'
export type PaydayAdjustment = 'previous_business_day' | 'next_business_day' | 'none'
export type TransportUnit = 'per_shift' | 'per_work_day' | 'per_period'
export type ShiftStatus = 'scheduled' | 'worked' | 'cancelled'
export type TimeAxis = 'work_month' | 'expected_pay_month' | 'paid_month'
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6
export type SeriesChangeScope = 'this_only' | 'this_and_following' | 'all'

export interface Workplace {
  id: string
  userId: string
  name: string
  color: string
  colorSyncMode: ColorSyncMode
  googleEventColorId?: string | null
  timezone: string
  cutoffDay: number
  payDay: number
  payMonthOffset: 0 | 1 | 2
  roundingUnit: RoundingUnit
  roundingMethod: RoundingMethod
  paydayAdjustment: PaydayAdjustment
  archivedAt: string | null
  revision: number
}

export interface TimebandRate {
  startMinute: number
  endMinute: number
  hourlyYen: number
}

export interface WageRate {
  id: string
  userId: string
  workplaceId: string
  effectiveFrom: string
  payType: PayType
  baseHourlyYen?: number
  weekdayRates?: Partial<Record<Weekday | 'holiday', number>>
  timebandRates?: TimebandRate[]
  unitYen?: number
  holidayBonusYen?: number
}

export interface PayPolicy {
  id: string
  userId: string
  workplaceId: string
  effectiveFrom: string
  transportUnit: TransportUnit
  transportYen: number
  transportCapYen?: number
  nightStartMinute: number
  nightEndMinute: number
  nightPremiumPercent: number
  holidayWeekdays: Weekday[]
  includeJapaneseHolidays: boolean
  holidayPremiumPercent: number
}

/** Minutes from midnight on workOn. 1440 is midnight on the next day. */
export interface ShiftBreak {
  id: string
  startMinuteFromShiftDate: number
  endMinuteFromShiftDate: number
}

export interface ShiftTiming {
  startMinute: number
  endMinute: number
  endDayOffset: 0 | 1
  breakMinutes: number
  unitCount: number
}

export interface Shift extends ShiftTiming {
  id: string
  userId: string
  workplaceId: string
  payPeriodId: string
  seriesId?: string
  originalLocalDate?: string
  exceptionState: 'none' | 'modified' | 'cancelled' | 'detached'
  workOn: string
  breaks: ShiftBreak[]
  status: ShiftStatus
  colorSyncMode?: ColorSyncMode | null
  googleEventColorId?: string | null
  appColor?: string | null
  lockedRateId?: string
  lockedPolicyId?: string | null
  lockedHourlyYen?: number
  lockedUnitYen?: number
  note: string
  revision: number
}

export interface ShiftPattern extends ShiftTiming {
  id: string
  userId: string
  workplaceId: string
  label: string
  lastUsedAt: string
  pinnedAt: string | null
}

export interface ShiftSeries extends ShiftTiming {
  id: string
  userId: string
  workplaceId: string
  seriesGroupId: string
  splitFromId?: string
  startOn: string
  weekdays: Weekday[]
  intervalWeeks: number
  occurrencesCount?: number
  endOn?: string
  revision: number
}

export interface PayPeriod {
  id: string
  userId: string
  workplaceId: string
  startsOn: string
  endsBefore: string
  expectedPayOn: string
  actualGrossYen?: number | null
  payslipNetYen?: number | null
  snapshotEstimatedGrossYen?: number | null
  snapshotTakenAt?: string | null
  revision: number
}

export interface PayLineItem {
  id: string
  payPeriodId: string
  shiftId?: string
  kind: 'base' | 'night' | 'holiday' | 'transport' | 'holiday_bonus' | 'other'
  minutes?: number
  unitYen?: number
  premiumPercent?: number
  amountYen: number
  label: string
  isProvisional: boolean
}

export interface PayReceipt {
  id: string
  userId: string
  payPeriodId: string
  paidOn: string
  receivedYen: number
  source: 'manual' | 'muse_me'
  sourceAccountRef?: string
  externalTransactionId?: string
  payerLabel?: string
  note?: string
  confirmedAt: string
  revision: number
}

export interface MuseReceiptCandidate {
  id: string
  userId: string
  suggestedPayPeriodId?: string
  paidOn: string
  receivedYen: number
  payerLabel: string
  sourceAccountRef: string
  externalTransactionId: string
  matchReason: string
  matchedReceiptId?: string
  status: 'pending' | 'accepted' | 'linked' | 'skipped'
}

export interface GoogleCalendarItem {
  id: string
  summary: string
  backgroundColor: string
  primary?: boolean
  isAppCreated?: boolean
}

export interface CalendarConnection {
  id: string
  userId: string
  status: 'disconnected' | 'connected' | 'needs_reconnect'
  calendarName: string
  calendarId?: string
  selectedCalendarId?: string
  selectedCalendarName?: string
  selectedCalendarColor?: string
  availableCalendars: GoogleCalendarItem[]
  lastSyncedAt?: string
  unsyncedCount: number
  lastErrorCode?: string
}

export interface McpConnection {
  id: string
  userId: string
  clientName: string
  scopes: string[]
  createdAt: string
  lastUsedAt?: string
  disabledAt?: string
}

export interface PayrollTotals {
  estimatedGrossYen: number
  baseMinutes: number
  nightMinutes: number
  holidayMinutes: number
  transportYen: number
  transportCapped: boolean
  lineItems: PayLineItem[]
  isProvisional: boolean
}

export interface MissingRateError {
  error: 'MISSING_RATE'
  shiftId: string
}

export type ShiftPayResult = PayrollTotals | MissingRateError
export type PayrollCalculationResult = PayrollTotals | (MissingRateError & { missingRateShiftIds: string[] })

export interface PeriodSummary {
  period: PayPeriod
  payroll: PayrollCalculationResult
  estimatedGrossYen: number | null
  actualGrossYen: number | null
  payslipNetYen: number | null
  snapshotEstimatedGrossYen: number | null
  receivedYen: number | null
  receiptStatus: 'confirmed' | 'unconfirmed'
}

export interface MonthAxisSummary {
  axis: TimeAxis
  month: string
  workplaceId: string
  estimatedGrossYen: number | null
  actualGrossYen: number | null
  payslipNetYen: number | null
  receivedYen: number | null
}

export interface AnnualTargetProgress {
  year: number
  axis: TimeAxis
  annualTargetYen: number | null
  estimatedGrossYen: number | null
  actualGrossYen: number | null
  receivedYen: number | null
  remainingYen: number | null
  actualRemainingYen: number | null
}
