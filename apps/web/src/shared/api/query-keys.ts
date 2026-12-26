import type { TimeAxis } from '@shiftwithme/domain'
import type { ShiftFilters } from './client'

const user = (userId: string) => ['shift-with-me', 'user', userId] as const
const workplaces = (userId: string) => [...user(userId), 'workplaces'] as const
const shifts = (userId: string) => [...user(userId), 'shifts'] as const
const payPeriods = (userId: string) => [...user(userId), 'pay-periods'] as const
const payroll = (userId: string) => [...user(userId), 'payroll'] as const

export const queryKeys = {
  session: ['shift-with-me', 'session'] as const,
  user,
  settings: (userId: string) => [...user(userId), 'settings'] as const,
  workplaces,
  workplace: (userId: string, id: string) => [...workplaces(userId), 'detail', id] as const,
  wageRates: (userId: string, workplaceId: string) => [...workplaces(userId), 'wage-rates', workplaceId] as const,
  payPolicies: (userId: string, workplaceId: string) => [...workplaces(userId), 'pay-policies', workplaceId] as const,
  shifts,
  shiftList: (userId: string, filters: ShiftFilters = {}) => [...shifts(userId), 'list', filters] as const,
  shift: (userId: string, id: string) => [...shifts(userId), 'detail', id] as const,
  shiftPatterns: (userId: string, workplaceId?: string) => [...user(userId), 'shift-patterns', workplaceId ?? null] as const,
  shiftSeries: (userId: string, workplaceId?: string) => [...user(userId), 'shift-series', workplaceId ?? null] as const,
  payPeriods,
  payPeriodList: (userId: string, workplaceId?: string) => [...payPeriods(userId), 'list', workplaceId ?? null] as const,
  payPeriod: (userId: string, id: string) => [...payPeriods(userId), 'detail', id] as const,
  payReceipts: (userId: string, payPeriodId?: string) => [...user(userId), 'receipts', payPeriodId ?? null] as const,
  receiptCandidates: (userId: string) => [...user(userId), 'receipt-candidates'] as const,
  payroll,
  monthSummaries: (userId: string, axis: TimeAxis, year?: number) => [...payroll(userId), 'months', axis, year ?? null] as const,
  annualTarget: (userId: string, year: number, axis: TimeAxis) => [...payroll(userId), 'annual-target', year, axis] as const,
  calendarConnection: (userId: string) => [...user(userId), 'calendar'] as const,
  mcpConnections: (userId: string) => [...user(userId), 'mcp'] as const,
}
