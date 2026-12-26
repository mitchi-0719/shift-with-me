import type { ShiftStatus, TimeAxis } from '@shiftwithme/domain'

const tokyoDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' })
export const todayOn = () => tokyoDate.format(new Date())
export function dayLabel(value: string) {
  const day = new Date(value + 'T00:00:00Z')
  return `${day.getUTCMonth() + 1}月${day.getUTCDate()}日（${weekdays[day.getUTCDay()]}）`
}
export const weekdays = ['日', '月', '火', '水', '木', '金', '土'] as const
export const shiftLabels: Record<ShiftStatus, string> = { scheduled: '予定', worked: '勤務済み', cancelled: '取消' }
export const axisLabels: Record<TimeAxis, string> = { work_month: '勤務月', expected_pay_month: '予定支給月', paid_month: '着金月' }
const mcpScopeLabels: Record<string, string> = {
  'shifts:read': 'シフトの参照',
  'shifts:write': 'シフトの登録と変更',
  'pay:read': '給与の参照',
  'pay:write': '着金の記録',
}

export function mcpScopeLabel(scope: string) {
  return Object.hasOwn(mcpScopeLabels, scope) ? mcpScopeLabels[scope] : '未対応の操作'
}

const currency = new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY' })
const dateFormat = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'long', timeZone: 'UTC' })
const monthFormat = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long', timeZone: 'UTC' })

export const yen = (value: number | null | undefined) => value == null ? '—' : currency.format(value)
export const time = (value: number) => [Math.floor(value / 60), value % 60].map((part) => String(part).padStart(2, '0')).join(':')
export const minutes = (value: string) => {
  const [hours = 0, mins = 0] = value.split(':').map(Number)
  return hours * 60 + mins
}
export const date = (value: string) => dateFormat.format(new Date(value))
export const monthLabel = (value: string) => monthFormat.format(new Date(value + '-01'))
export const moveMonth = (month: string, offset: number) => {
  const value = new Date(month + '-01T00:00:00Z')
  value.setUTCMonth(value.getUTCMonth() + offset)
  return value.toISOString().slice(0, 7)
}

const errorLabels: Record<string, string> = {
  MISSING_RATE: '勤務日に適用される給与単価を登録してください。',
  EXACT_SHIFT_CONFLICT: '同じ勤務先に同じ時間のシフトがあります。',
  PARTIAL_SHIFT_CONFLICT: '時間が重なるシフトがあります。内容を確認してください。',
  REVISION_CONFLICT: 'データが更新されました。入力を開き直して確認してください。',
  WORKPLACE_ARCHIVED: 'アーカイブ済みの勤務先です。',
  RECEIPT_MISMATCH: '着金の日付、金額、給与期間が一致する記録を選んでください。',
  DUPLICATE_WAGE_RATE_DATE: '同じ適用開始日の給与単価が登録されています。',
  DUPLICATE_PAY_POLICY_DATE: '同じ適用開始日の手当ルールが登録されています。',
  NOT_FOUND: '対象のデータが見つかりません。',
  INVALID_SERIES: '定期シリーズの曜日と終了条件を確認してください。',
  SERIES_LIMIT_EXCEEDED: '定期シリーズは52回以内かつ開始日から6か月以内で指定してください。',
  DUPLICATE_EXTERNAL_RECEIPT: 'この取引はすでに着金記録に登録されています。',
  RECEIPT_CANDIDATE_ALREADY_RESOLVED: 'この着金候補は確認済みです。',
  CALENDAR_NOT_CONNECTED: 'Google カレンダー に接続してから再同期してください。',
}

export function errorMessage(error: unknown) {
  if (!(error instanceof Error)) return '操作を完了できませんでした。'
  if ('issues' in error && Array.isArray(error.issues)) {
    return error.issues.map((issue: { message: string }) => errorLabels[issue.message] ?? issue.message).join('。')
  }
  return errorLabels[error.message] ?? error.message
}

export function optionalNumber(form: FormData, name: string) {
  const value = form.get(name)
  return value == null || value === '' ? undefined : Number(value)
}
