import {
  computePayPeriodRange, expandSeriesDates, resolveShiftRules,
} from '@shiftwithme/domain'
import type {
  CalendarConnection, GoogleCalendarItem, McpConnection, MuseReceiptCandidate, PayPeriod, PayPolicy, PayReceipt, Shift,
  ShiftPattern, ShiftSeries, UserProfile, UserSettings, WageRate, Workplace,
} from '@shiftwithme/domain'

export const DEMO_USER_ID = 'user-me'
export const DEMO_TODAY = '2026-12-26'

export interface DemoUserData {
  profile: UserProfile
  settings: UserSettings
  workplaces: Workplace[]
  wageRates: WageRate[]
  payPolicies: PayPolicy[]
  shifts: Shift[]
  shiftPatterns: ShiftPattern[]
  shiftSeries: ShiftSeries[]
  payPeriods: PayPeriod[]
  payReceipts: PayReceipt[]
  receiptCandidates: MuseReceiptCandidate[]
  calendarConnection: CalendarConnection
  mcpConnections: McpConnection[]
}

function emptyUser(id: string, name: string, annualTargetYen: number | null): DemoUserData {
  return {
    profile: { id, name },
    settings: { userId: id, annualTargetYen },
    workplaces: [], wageRates: [], payPolicies: [], shifts: [], shiftPatterns: [], shiftSeries: [],
    payPeriods: [], payReceipts: [], receiptCandidates: [], mcpConnections: [],
    calendarConnection: {
      id: 'calendar-' + id, userId: id, status: 'disconnected', calendarName: 'ShiftWithMe',
      availableCalendars: [], unsyncedCount: 0,
    },
  }
}

export function getOrCreatePayPeriod(data: DemoUserData, workplace: Workplace, workOn: string): PayPeriod {
  const existing = data.payPeriods.find((period) => period.userId === workplace.userId &&
    period.workplaceId === workplace.id && period.startsOn <= workOn && workOn < period.endsBefore)
  if (existing) return existing

  const range = computePayPeriodRange(workOn, workplace)
  const neighbors = data.payPeriods.filter((period) => period.userId === workplace.userId && period.workplaceId === workplace.id)
  // A payroll cycle edit applies to new periods while keeping previously assigned periods intact.
  for (const period of neighbors) {
    if (workOn < period.startsOn && period.startsOn < range.endsBefore) range.endsBefore = period.startsOn
    if (period.endsBefore <= workOn && range.startsOn < period.endsBefore) range.startsOn = period.endsBefore
  }
  const period: PayPeriod = {
    id: workplace.id + ':' + range.startsOn, userId: workplace.userId, workplaceId: workplace.id,
    ...range, actualGrossYen: null, payslipNetYen: null,
    snapshotEstimatedGrossYen: null, snapshotTakenAt: null, revision: 1,
  }
  data.payPeriods.push(period)
  return period
}

export function lockShiftRules(data: DemoUserData, shift: Shift): Shift {
  const { rate, policy } = resolveShiftRules(shift, data.wageRates, data.payPolicies)
  if (!rate) throw new Error('MISSING_RATE')
  const unitLocks = {
    lockedRateId: rate.id, lockedPolicyId: policy?.id ?? null,
    lockedUnitYen: rate.payType === 'daily_unit' ? rate.unitYen : undefined,
    lockedHourlyYen: rate.payType === 'base_hourly' ? rate.baseHourlyYen : undefined,
  }
  return { ...shift, ...unitLocks }
}

export function createMockSeed(): DemoUserData {
  const me = emptyUser(DEMO_USER_ID, 'さくら', 1_030_000)
  me.profile.email = 'sakura@example.test'
  const workplaceDefaults = {
    timezone: 'Asia/Tokyo', payMonthOffset: 1, roundingUnit: 'per_shift',
    roundingMethod: 'floor', archivedAt: null, revision: 1, colorSyncMode: 'calendar_default',
  } as const
  const cafe: Workplace = {
    ...workplaceDefaults, id: 'cafe-lumine', userId: DEMO_USER_ID, name: 'カフェ ルミネ', color: '#0f766e',
    cutoffDay: 20, payDay: 10, paydayAdjustment: 'previous_business_day',
  }
  const school: Workplace = {
    ...workplaceDefaults, id: 'school-seminar', userId: DEMO_USER_ID, name: '進学塾ゼミ', color: '#059669',
    colorSyncMode: 'google_event_color', googleEventColorId: '10',
    cutoffDay: 31, payDay: 25, paydayAdjustment: 'next_business_day',
  }
  const warehouse: Workplace = {
    ...workplaceDefaults, id: 'warehouse-night', userId: DEMO_USER_ID, name: '物流倉庫ナイト', color: '#b45309',
    colorSyncMode: 'app_only',
    cutoffDay: 31, payDay: 15, paydayAdjustment: 'previous_business_day', roundingUnit: 'per_period',
  }
  me.workplaces.push(cafe, school, warehouse)

  const rule = (workplace: Workplace) => ({
    workplaceId: workplace.id, userId: workplace.userId, effectiveFrom: '2026-10-01',
  })
  me.wageRates.push(
    { ...rule(cafe), id: 'rate-cafe', payType: 'timeband_hourly', timebandRates: [
      { startMinute: 0, endMinute: 1020, hourlyYen: 1200 },
      { startMinute: 1020, endMinute: 1440, hourlyYen: 1300 },
    ] },
    { ...rule(school), id: 'rate-school', payType: 'daily_unit', unitYen: 2800, holidayBonusYen: 300 },
    { ...rule(warehouse), id: 'rate-warehouse-original', payType: 'base_hourly', baseHourlyYen: 1250 },
    { ...rule(warehouse), id: 'rate-warehouse-revised', effectiveFrom: '2027-01-05', payType: 'base_hourly', baseHourlyYen: 1350 },
  )
  const policy = {
    nightStartMinute: 1320, nightEndMinute: 300, nightPremiumPercent: 25,
    holidayWeekdays: [], includeJapaneseHolidays: false, holidayPremiumPercent: 0,
  }
  me.payPolicies.push(
    { ...policy, ...rule(cafe), id: 'policy-cafe', transportUnit: 'per_work_day', transportYen: 500,
      holidayWeekdays: [0, 6], includeJapaneseHolidays: true, holidayPremiumPercent: 10 },
    { ...policy, ...rule(school), id: 'policy-school', transportUnit: 'per_shift', transportYen: 600,
      holidayWeekdays: [0, 6], includeJapaneseHolidays: true },
    { ...policy, ...rule(warehouse), id: 'policy-warehouse', transportUnit: 'per_period', transportYen: 10_000,
      transportCapYen: 10_000 },
  )

  const addShift = (
    data: DemoUserData, workplace: Workplace, id: string, workOn: string, startMinute: number, endMinute: number,
    fields: Partial<Pick<Shift, 'endDayOffset' | 'breakMinutes' | 'breaks' | 'unitCount' | 'status' | 'note' |
      'seriesId' | 'originalLocalDate' | 'exceptionState' | 'colorSyncMode' | 'googleEventColorId'>> = {},
  ) => {
    const period = getOrCreatePayPeriod(data, workplace, workOn)
    const shift: Shift = {
      id, userId: workplace.userId, workplaceId: workplace.id, payPeriodId: period.id, workOn,
      startMinute, endMinute, endDayOffset: 0, breakMinutes: 0, breaks: [], unitCount: 1,
      exceptionState: 'none', status: workOn <= DEMO_TODAY ? 'worked' : 'scheduled', note: '', revision: 1,
      ...fields,
    }
    data.shifts.push(shift.status === 'worked' ? lockShiftRules(data, shift) : shift)
    return period
  }

  const novemberCafe = addShift(me, cafe, 'shift-cafe-nov', '2026-11-14', 540, 860, { note: '退勤時刻を後から20分延長' })
  addShift(me, cafe, 'shift-cafe-am', '2026-12-06', 540, 780)
  addShift(me, cafe, 'shift-cafe-pm', '2026-12-06', 1020, 1260)
  addShift(me, cafe, 'shift-cafe-dec', '2026-12-23', 600, 900, { breakMinutes: 30 })
  addShift(me, cafe, 'shift-cafe-jan', '2027-01-09', 600, 900, {
    breakMinutes: 30, colorSyncMode: 'google_event_color', googleEventColorId: '11',
  })
  addShift(me, cafe, 'shift-cafe-feb', '2027-02-07', 600, 900, { breakMinutes: 30 })

  addShift(me, school, 'shift-school-nov', '2026-11-22', 840, 1080, { unitCount: 2 })
  addShift(me, school, 'shift-school-dec', '2026-12-20', 840, 1080, { unitCount: 2 })

  const novemberWarehouse = addShift(me, warehouse, 'shift-warehouse-nov', '2026-11-28', 1260, 120,
    { endDayOffset: 1, breakMinutes: 30 })
  addShift(me, warehouse, 'shift-warehouse-exact', '2026-12-18', 1260, 120, {
    endDayOffset: 1, breakMinutes: 30, note: '休憩 23:30〜翌00:00',
    breaks: [{ id: 'break-warehouse-exact', startMinuteFromShiftDate: 1410, endMinuteFromShiftDate: 1440 }],
  })
  addShift(me, warehouse, 'shift-warehouse-provisional', '2026-12-28', 1260, 120, {
    endDayOffset: 1, breakMinutes: 30, note: '休憩の時間帯は未定',
  })
  addShift(me, warehouse, 'shift-warehouse-revised', '2027-01-07', 1260, 120, { endDayOffset: 1 })

  const initial: ShiftSeries = {
    id: 'series-school-original', userId: DEMO_USER_ID, workplaceId: school.id, seriesGroupId: 'series-school-winter',
    startOn: '2026-12-11', weekdays: [5], intervalWeeks: 1, occurrencesCount: 3,
    startMinute: 1020, endMinute: 1200, endDayOffset: 0, breakMinutes: 0, unitCount: 2, revision: 2,
  }
  const following: ShiftSeries = {
    ...initial, id: 'series-school-following', splitFromId: initial.id, startOn: '2027-01-01', occurrencesCount: 5,
    startMinute: 1080, endMinute: 1260, revision: 1,
  }
  for (const series of [initial, following]) {
    me.shiftSeries.push(series)
    const result = expandSeriesDates(series)
    if ('error' in result) throw new Error(result.error)
    for (const workOn of result.dates) {
      const cancelled = workOn === '2026-12-25'
      addShift(me, school, 'shift-series-school-' + workOn, workOn, series.startMinute, series.endMinute, {
        unitCount: series.unitCount, seriesId: series.id, originalLocalDate: workOn,
        ...(cancelled ? { status: 'cancelled', exceptionState: 'cancelled', note: 'この回だけ休み' } : {}),
      })
    }
  }

  me.shiftPatterns.push(
    { id: 'pattern-cafe-am', userId: DEMO_USER_ID, workplaceId: cafe.id, label: 'カフェ朝番',
      startMinute: 540, endMinute: 780, endDayOffset: 0, breakMinutes: 0, unitCount: 1,
      lastUsedAt: '2026-12-06T00:00:00Z', pinnedAt: '2026-12-06T12:00:00Z' },
    { id: 'pattern-warehouse-night', userId: DEMO_USER_ID, workplaceId: warehouse.id, label: '倉庫夜勤',
      startMinute: 1260, endMinute: 120, endDayOffset: 1, breakMinutes: 30, unitCount: 1,
      lastUsedAt: '2026-12-18T12:00:00Z', pinnedAt: null },
    { id: 'pattern-school-evening', userId: DEMO_USER_ID, workplaceId: school.id, label: '夕方の塾 2コマ',
      startMinute: 1020, endMinute: 1200, endDayOffset: 0, breakMinutes: 0, unitCount: 2,
      lastUsedAt: '2026-12-11T08:00:00Z', pinnedAt: null },
  )

  Object.assign(novemberCafe, {
    actualGrossYen: 7150, payslipNetYen: 7000, snapshotEstimatedGrossYen: 7100,
    snapshotTakenAt: '2026-12-10T09:00:00+09:00', revision: 2,
  })
  me.payReceipts.push({
    id: 'receipt-cafe-manual', userId: DEMO_USER_ID, payPeriodId: novemberCafe.id,
    paidOn: '2026-12-10', receivedYen: 7000, source: 'manual', payerLabel: 'カフェ ルミネ',
    confirmedAt: '2026-12-10T12:00:00+09:00', revision: 1,
  })
  me.receiptCandidates.push(
    { id: 'candidate-cafe', userId: DEMO_USER_ID, suggestedPayPeriodId: novemberCafe.id,
      paidOn: '2026-12-10', receivedYen: 7000, payerLabel: 'カフェ ルミネ', sourceAccountRef: 'demo-me-main',
      externalTransactionId: 'demo-tx-cafe-dec', matchReason: '振込日、金額、振込元が手入力の着金と一致',
      matchedReceiptId: 'receipt-cafe-manual', status: 'pending' },
    { id: 'candidate-warehouse', userId: DEMO_USER_ID, suggestedPayPeriodId: novemberWarehouse.id,
      paidOn: '2026-12-15', receivedYen: 16_200, payerLabel: '物流倉庫ナイト', sourceAccountRef: 'demo-me-main',
      externalTransactionId: 'demo-tx-warehouse-dec', matchReason: '振込元と支給予定日が一致', status: 'pending' },
  )

  const defaultCalendar: GoogleCalendarItem = {
    id: 'cal-shiftwithme', summary: 'シフト（ShiftWithMe）', backgroundColor: '#039be5', isAppCreated: true,
  }
  me.calendarConnection = {
    ...me.calendarConnection, status: 'connected', calendarId: defaultCalendar.id, calendarName: defaultCalendar.summary,
    selectedCalendarId: defaultCalendar.id, selectedCalendarName: defaultCalendar.summary,
    selectedCalendarColor: defaultCalendar.backgroundColor,
    availableCalendars: [
      defaultCalendar,
      { id: 'cal-primary', summary: 'メインカレンダー', backgroundColor: '#475569', primary: true },
      { id: 'cal-work', summary: '仕事', backgroundColor: '#0b8043' },
      { id: 'cal-shared', summary: '家族共有の予定', backgroundColor: '#f4511e' },
    ],
    lastSyncedAt: '2026-12-26T00:00:00Z', unsyncedCount: 2,
  }
  me.mcpConnections.push({
    id: 'mcp-muse', userId: DEMO_USER_ID, clientName: 'Muse', scopes: ['shifts:read', 'shifts:write', 'pay:read', 'pay:write'],
    createdAt: '2026-12-01T00:00:00Z', lastUsedAt: '2026-12-25T09:00:00Z',
  })
  return me
}
