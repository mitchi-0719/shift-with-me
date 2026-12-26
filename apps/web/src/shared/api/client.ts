import type {
  AnnualTargetProgress, BulkCreateShiftsInput, CalendarConnection, CreateShiftInput, CreateShiftSeriesInput,
  CreateWorkplaceInput, McpConnection, MonthAxisSummary, MuseReceiptCandidate, PayPolicy, PayPolicyInput,
  PayReceipt, PeriodSummary, RegisterPayslipInput, RegisterReceiptInput, SeriesChangeInput, SeriesChangePreview,
  Shift, ShiftPattern, ShiftSeries, TimeAxis, UpdateShiftInput, UpdateWorkplaceInput, UserProfile, UserSettings,
  WageRate, WageRateInput, Workplace,
} from '@shiftwithme/domain'
import { MockApiClient } from './mock-client'

export { ApiError, ConflictError } from './errors'

export interface ShiftFilters {
  workplaceId?: string
  startsOn?: string
  endsBefore?: string
}

export interface BulkShiftPreview {
  rows: { shift: CreateShiftInput; exact: boolean; partial: boolean }[]
  eligibleCount: number
}

export interface ReceiptMatchInput {
  payPeriodId: string
  receiptId?: string
  receiptRevision?: number
}

export interface DataExport {
  filename: string
  contentType: string
  content: string
}

export interface ShiftWithMeApiClient {
  getCurrentUser(): Promise<UserProfile>
  resetDemoData(): Promise<void>
  getUserSettings(): Promise<UserSettings>
  setAnnualTarget(annualTargetYen: number | null): Promise<UserSettings>
  listWorkplaces(): Promise<Workplace[]>
  getWorkplace(id: string): Promise<Workplace>
  createWorkplace(input: CreateWorkplaceInput): Promise<Workplace>
  updateWorkplace(id: string, input: UpdateWorkplaceInput): Promise<Workplace>
  archiveWorkplace(id: string, revision: number, archived?: boolean): Promise<Workplace>
  listWageRates(workplaceId: string): Promise<WageRate[]>
  createWageRate(input: WageRateInput): Promise<WageRate>
  listPayPolicies(workplaceId: string): Promise<PayPolicy[]>
  createPayPolicy(input: PayPolicyInput): Promise<PayPolicy>
  listShifts(filters?: ShiftFilters): Promise<Shift[]>
  getShift(id: string): Promise<Shift>
  createShift(input: CreateShiftInput, allowPartialOverlap?: boolean): Promise<Shift>
  updateShift(id: string, input: UpdateShiftInput, allowPartialOverlap?: boolean): Promise<Shift>
  cancelShift(id: string, revision: number): Promise<Shift>
  deleteShift(id: string, revision: number): Promise<void>
  listShiftPatterns(workplaceId?: string): Promise<ShiftPattern[]>
  pinShiftPattern(id: string, pinned: boolean): Promise<ShiftPattern>
  deleteShiftPattern(id: string): Promise<void>
  previewBulkCreateShifts(input: BulkCreateShiftsInput): Promise<BulkShiftPreview>
  bulkCreateShifts(input: BulkCreateShiftsInput): Promise<Shift[]>
  listShiftSeries(workplaceId?: string): Promise<ShiftSeries[]>
  createShiftSeries(input: CreateShiftSeriesInput, allowPartialOverlap?: boolean): Promise<ShiftSeries>
  previewSeriesChange(shiftId: string, input: SeriesChangeInput): Promise<SeriesChangePreview>
  applySeriesChange(shiftId: string, input: SeriesChangeInput, revisions: Readonly<Record<string, number>>,
    allowPartialOverlap?: boolean): Promise<Shift[]>
  listPayPeriods(workplaceId?: string): Promise<PeriodSummary[]>
  getPayPeriod(id: string): Promise<PeriodSummary>
  registerPayslip(id: string, input: RegisterPayslipInput): Promise<PeriodSummary>
  listPayReceipts(payPeriodId?: string): Promise<PayReceipt[]>
  registerReceipt(input: RegisterReceiptInput): Promise<PayReceipt>
  updateReceipt(id: string, revision: number, input: RegisterReceiptInput): Promise<PayReceipt>
  deleteReceipt(id: string, revision: number): Promise<void>
  getMonthSummaries(axis: TimeAxis, year?: number): Promise<MonthAxisSummary[]>
  getAnnualTargetProgress(year: number, axis?: TimeAxis): Promise<AnnualTargetProgress>
  listReceiptCandidates(): Promise<MuseReceiptCandidate[]>
  confirmReceiptCandidate(id: string, input: ReceiptMatchInput): Promise<PayReceipt>
  skipReceiptCandidate(id: string): Promise<MuseReceiptCandidate>
  getCalendarConnection(): Promise<CalendarConnection>
  setCalendarConnected(connected: boolean): Promise<CalendarConnection>
  selectCalendar(calendarId: string): Promise<CalendarConnection>
  createGoogleCalendar(input: { summary: string; backgroundColor: string }): Promise<CalendarConnection>
  retryCalendarSync(): Promise<CalendarConnection>
  listMcpConnections(): Promise<McpConnection[]>
  disableMcpConnection(id: string): Promise<McpConnection>
  exportData(format: 'json' | 'csv'): Promise<DataExport>
}

let client: ShiftWithMeApiClient | undefined

export function getApiClient(): ShiftWithMeApiClient {
  // When the backend is ready, instantiate http-client.ts (Hono RPC hc<AppType>) here.
  return client ??= new MockApiClient()
}
