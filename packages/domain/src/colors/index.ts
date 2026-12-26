import type { CalendarConnection, Shift, Workplace } from '../types'

export type ColorSyncMode = 'calendar_default' | 'google_event_color' | 'app_only'

const DEFAULT_GOOGLE_EVENT_COLOR = { id: '7', name: 'ピーコック', hex: '#039be5' } as const

export const GOOGLE_CALENDAR_EVENT_COLORS = [
  { id: '1', name: 'ラベンダー', hex: '#7986cb' },
  { id: '2', name: 'セージ', hex: '#33b679' },
  { id: '3', name: 'ブドウ', hex: '#8e24aa' },
  { id: '4', name: 'フラミンゴ', hex: '#e67c73' },
  { id: '5', name: 'バナナ', hex: '#f6bf26' },
  { id: '6', name: 'ミカン', hex: '#f4511e' },
  DEFAULT_GOOGLE_EVENT_COLOR,
  { id: '8', name: 'グラファイト', hex: '#616161' },
  { id: '9', name: 'ブルーベリー', hex: '#3f51b5' },
  { id: '10', name: 'バジル', hex: '#0b8043' },
  { id: '11', name: 'トマト', hex: '#d50000' },
] as const

export const APP_ONLY_COLOR_SWATCHES = [
  '#475569', '#1e40af', '#0f766e', '#3f6212', '#b45309', '#9f1239', '#6b21a8',
] as const

type WorkplaceColor = Pick<Workplace, 'color' | 'colorSyncMode' | 'googleEventColorId'>
type ShiftColor = Pick<Shift, 'colorSyncMode' | 'googleEventColorId' | 'appColor'>
type CalendarColor = Pick<CalendarConnection, 'status' | 'selectedCalendarColor'>

export interface ResolvedColor {
  displayHex: string
  mode: ColorSyncMode
  googleEventColorId: string | null
  isOverriddenByShift: boolean
  syncsColorToGoogle: boolean
  label: string
}

export function findGoogleEventColor(colorId?: string | null) {
  return GOOGLE_CALENDAR_EVENT_COLORS.find((color) => color.id === colorId)
}

export function resolveWorkplaceColor(workplace: WorkplaceColor, calendar?: CalendarColor | null): ResolvedColor {
  return resolveShiftColor({}, workplace, calendar)
}

export function resolveShiftColor(shift: ShiftColor, workplace: WorkplaceColor, calendar?: CalendarColor | null): ResolvedColor {
  const mode = shift.colorSyncMode ?? workplace.colorSyncMode
  const isOverriddenByShift = shift.colorSyncMode != null

  if (mode === 'google_event_color') {
    const colorId = isOverriddenByShift ? shift.googleEventColorId : workplace.googleEventColorId
    const color = findGoogleEventColor(colorId) ?? DEFAULT_GOOGLE_EVENT_COLOR
    return { mode, isOverriddenByShift, displayHex: color.hex, googleEventColorId: color.id,
      syncsColorToGoogle: true, label: color.name }
  }

  const calendarColor = calendar?.status === 'connected' ? calendar.selectedCalendarColor : undefined
  const appColor = isOverriddenByShift ? shift.appColor : undefined
  const displayHex = (mode === 'app_only' ? appColor : calendarColor) || workplace.color
  return { mode, isOverriddenByShift, displayHex, googleEventColorId: null, syncsColorToGoogle: false,
    label: mode === 'app_only' ? 'アプリ内のみ' : 'カレンダー既定色' }
}
