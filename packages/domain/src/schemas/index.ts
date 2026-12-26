import { z } from 'zod'
import { findGoogleEventColor } from '../colors'
import { isLocalDate, MINUTES_PER_DAY, minuteInBand } from '../dates'
import { expandSeriesDates } from '../series'
import type { ShiftBreak, ShiftTiming } from '../types'

const id = z.string().min(1)
const yen = z.number().int().nonnegative().safe()
const positiveInteger = z.number().int().positive().safe()
const revision = z.number().int().nonnegative().safe()
const minute = z.number().int().min(0).max(1439)
const weekday = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)])
const weekdays = z.array(weekday).max(7).refine((values) => new Set(values).size === values.length, '曜日が重複しています')
const payday = z.union([z.number().int().min(1).max(28), z.literal(31)])
const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i)
export const localDateSchema = z.string().refine(isLocalDate, '有効な日付を YYYY-MM-DD 形式で指定してください')
export const colorSyncModeSchema = z.enum(['calendar_default', 'google_event_color', 'app_only'])
export const googleEventColorIdSchema = z.string().refine((id) => findGoogleEventColor(id) !== undefined,
  'Google Calendar の予定色 ID は 1〜11 を指定してください')
export const createGoogleCalendarSchema = z.object({
  summary: z.string().trim().min(1),
  backgroundColor: hexColor,
})

export const createWorkplaceSchema = z.object({
  name: z.string().trim().min(1),
  color: hexColor,
  colorSyncMode: colorSyncModeSchema.default('calendar_default'),
  googleEventColorId: googleEventColorIdSchema.nullable().optional(),
  timezone: z.string().refine((value) => {
    try {
      new Intl.DateTimeFormat('ja-JP', { timeZone: value })
      return true
    } catch {
      return false
    }
  }, '無効なタイムゾーンです').default('Asia/Tokyo'),
  cutoffDay: payday,
  payDay: payday,
  payMonthOffset: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  roundingUnit: z.enum(['per_shift', 'per_period']).default('per_shift'),
  roundingMethod: z.enum(['floor', 'round', 'ceil']).default('floor'),
  paydayAdjustment: z.enum(['previous_business_day', 'next_business_day', 'none']).default('none'),
})
export const updateWorkplaceSchema = createWorkplaceSchema.partial().extend({
  colorSyncMode: colorSyncModeSchema.optional(),
  revision,
})

const ruleFields = { workplaceId: id, effectiveFrom: localDateSchema }
const timebandRate = z.object({
  startMinute: minute,
  endMinute: z.number().int().min(0).max(MINUTES_PER_DAY),
  hourlyYen: yen,
})
const timebandRates = z.array(timebandRate).min(1).max(MINUTES_PER_DAY).superRefine((bands, context) => {
  const covered = new Set<number>()
  for (const [index, band] of bands.entries()) {
    if (band.startMinute === band.endMinute) {
      context.addIssue({ code: 'custom', path: [index], message: '時給の時間帯が空です' })
      continue
    }
    for (let minute = 0; minute < MINUTES_PER_DAY; minute++) {
      if (!minuteInBand(minute, band.startMinute, band.endMinute)) continue
      if (covered.has(minute)) {
        context.addIssue({ code: 'custom', path: [index], message: '時給の時間帯が重複しています' })
        break
      }
      covered.add(minute)
    }
  }
})

const weekdayRates = z.object({
  0: yen.optional(), 1: yen.optional(), 2: yen.optional(), 3: yen.optional(),
  4: yen.optional(), 5: yen.optional(), 6: yen.optional(), holiday: yen.optional(),
})
export const wageRateSchema = z.discriminatedUnion('payType', [
  z.object({ ...ruleFields, payType: z.literal('base_hourly'), baseHourlyYen: yen }),
  z.object({
    ...ruleFields, payType: z.literal('weekday_hourly'), weekdayRates,
    baseHourlyYen: yen.optional(),
  }),
  z.object({
    ...ruleFields, payType: z.literal('timeband_hourly'), timebandRates,
    baseHourlyYen: yen.optional(),
  }),
  z.object({ ...ruleFields, payType: z.literal('daily_unit'), unitYen: yen, holidayBonusYen: yen.optional() }),
])

export const payPolicySchema = z.object({
  ...ruleFields,
  transportUnit: z.enum(['per_shift', 'per_work_day', 'per_period']),
  transportYen: yen,
  transportCapYen: yen.optional(),
  nightStartMinute: minute.default(1320),
  nightEndMinute: minute.default(300),
  nightPremiumPercent: yen.default(0),
  holidayWeekdays: weekdays.default([]),
  includeJapaneseHolidays: z.boolean().default(false),
  holidayPremiumPercent: yen.default(0),
})

export const shiftBreakSchema = z.object({
  id,
  startMinuteFromShiftDate: z.number().int().min(0).max(2879),
  endMinuteFromShiftDate: z.number().int().min(1).max(2879),
}).refine((value) => value.startMinuteFromShiftDate < value.endMinuteFromShiftDate, {
  path: ['endMinuteFromShiftDate'], message: '休憩終了は休憩開始より後にしてください',
})

const timing = {
  startMinute: minute,
  endMinute: minute,
  endDayOffset: z.union([z.literal(0), z.literal(1)]).default(0),
  breakMinutes: z.number().int().min(0).max(2879).default(0),
  unitCount: positiveInteger.default(1),
}

function validateTiming(value: ShiftTiming & { breaks?: ShiftBreak[] }, context: z.RefinementCtx) {
  const end = value.endMinute + value.endDayOffset * MINUTES_PER_DAY
  const duration = end - value.startMinute
  if (duration <= 0) {
    context.addIssue({ code: 'custom', path: ['endMinute'], message: '終了は開始より後にしてください' })
  }
  const breaks = [...(value.breaks ?? [])].sort((a, b) => a.startMinuteFromShiftDate - b.startMinuteFromShiftDate)
  let previousEnd = value.startMinute
  let breakTotal = 0
  for (const interval of breaks) {
    if (interval.startMinuteFromShiftDate < previousEnd || interval.endMinuteFromShiftDate > end) {
      context.addIssue({ code: 'custom', path: ['breaks'], message: '休憩は勤務時間内で重複しないようにしてください' })
      break
    }
    previousEnd = interval.endMinuteFromShiftDate
    breakTotal += interval.endMinuteFromShiftDate - interval.startMinuteFromShiftDate
  }
  if ((breaks.length ? breakTotal : value.breakMinutes) > duration) {
    context.addIssue({ code: 'custom', path: ['breakMinutes'], message: '休憩が勤務時間を超えています' })
  }
}

const shiftFields = z.object({
  workplaceId: id,
  workOn: localDateSchema,
  ...timing,
  breaks: z.array(shiftBreakSchema).default([]),
  status: z.enum(['scheduled', 'worked', 'cancelled']).default('scheduled'),
  note: z.string().default(''),
})
const shiftColorFields = {
  colorSyncMode: colorSyncModeSchema.nullable().optional(),
  googleEventColorId: googleEventColorIdSchema.nullable().optional(),
  appColor: hexColor.nullable().optional(),
}
export const createShiftSchema = shiftFields.extend(shiftColorFields).superRefine(validateTiming)
export const updateShiftSchema = shiftFields.extend({ ...shiftColorFields, revision }).superRefine(validateTiming)

export const bulkCreateShiftsSchema = z.object({
  shifts: z.array(createShiftSchema).min(1),
  allowPartialOverlap: z.boolean().default(false),
})

export const createShiftSeriesSchema = z.object({
  workplaceId: id,
  startOn: localDateSchema,
  weekdays,
  intervalWeeks: positiveInteger.default(1),
  ...timing,
  occurrencesCount: positiveInteger.optional(),
  endOn: localDateSchema.optional(),
  breaks: z.array(shiftBreakSchema).optional(),
  ...shiftColorFields,
}).superRefine((value, context) => {
  validateTiming(value, context)
  const result = expandSeriesDates(value)
  if ('error' in result) {
    context.addIssue({ code: 'custom', path: ['occurrencesCount'], message: result.error })
  }
})

export const seriesChangeScopeSchema = z.enum(['this_only', 'this_and_following', 'all'])
export const seriesChangeSchema = z.object({
  scope: seriesChangeScopeSchema,
  change: shiftFields.omit({ workOn: true, workplaceId: true, status: true }).partial().extend({
    ...shiftColorFields,
    status: z.enum(['scheduled', 'cancelled', 'worked']).optional(),
  }),
}).refine(({ scope, change }) => scope === 'this_only' || change.status !== 'worked', {
  path: ['change', 'status'], message: '勤務済みに変更できるのはこの日だけです',
})

export const registerPayslipSchema = z.object({
  revision,
  actualGrossYen: yen.nullable().optional(),
  payslipNetYen: yen.nullable().optional(),
}).refine((value) => value.actualGrossYen !== undefined || value.payslipNetYen !== undefined, {
  message: '総支給額または手取り額を指定してください',
})

export const registerReceiptSchema = z.object({
  payPeriodId: id,
  paidOn: localDateSchema,
  receivedYen: yen,
  payerLabel: z.string().optional(),
  note: z.string().optional(),
})

export const annualTargetSchema = z.object({ annualTargetYen: yen.nullable() })

export type CreateWorkplaceInput = z.input<typeof createWorkplaceSchema>
export type UpdateWorkplaceInput = z.input<typeof updateWorkplaceSchema>
export type WageRateInput = z.input<typeof wageRateSchema>
export type PayPolicyInput = z.input<typeof payPolicySchema>
export type CreateShiftInput = z.input<typeof createShiftSchema>
export type UpdateShiftInput = z.input<typeof updateShiftSchema>
export type BulkCreateShiftsInput = z.input<typeof bulkCreateShiftsSchema>
export type CreateShiftSeriesInput = z.input<typeof createShiftSeriesSchema>
export type SeriesChangeInput = z.input<typeof seriesChangeSchema>
export type RegisterPayslipInput = z.input<typeof registerPayslipSchema>
export type RegisterReceiptInput = z.input<typeof registerReceiptSchema>
