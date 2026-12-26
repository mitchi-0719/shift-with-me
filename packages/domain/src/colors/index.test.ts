import { describe, expect, it } from 'vitest'
import { findGoogleEventColor, resolveShiftColor, resolveWorkplaceColor } from './index'

const workplace = { color: '#4f46e5', colorSyncMode: 'calendar_default' } as const
const connected = { status: 'connected', selectedCalendarColor: '#3f51b5' } as const

describe('resolveWorkplaceColor', () => {
  it('uses the selected calendar color while connected', () => {
    expect(resolveWorkplaceColor(workplace, connected)).toMatchObject({
      displayHex: '#3f51b5', mode: 'calendar_default', googleEventColorId: null,
      isOverriddenByShift: false, syncsColorToGoogle: false,
    })
  })

  it('falls back to the workplace color without a connected calendar color', () => {
    for (const calendar of [undefined, null, { status: 'connected' },
      { ...connected, status: 'disconnected' }, { ...connected, status: 'needs_reconnect' }] as const) {
      expect(resolveWorkplaceColor(workplace, calendar).displayHex).toBe(workplace.color)
    }
  })

  it.each([
    ['1', '#7986cb'], ['2', '#33b679'], ['3', '#8e24aa'], ['4', '#e67c73'],
    ['5', '#f6bf26'], ['6', '#f4511e'], ['7', '#039be5'], ['8', '#616161'],
    ['9', '#3f51b5'], ['10', '#0b8043'], ['11', '#d50000'],
  ])('maps Google event color %s to %s', (id, hex) => {
    expect(findGoogleEventColor(id)).toMatchObject({ id, hex })
    expect(resolveWorkplaceColor({ ...workplace, colorSyncMode: 'google_event_color', googleEventColorId: id }, connected))
      .toMatchObject({ displayHex: hex, mode: 'google_event_color', googleEventColorId: id, syncsColorToGoogle: true })
  })

  it('falls back to Peacock when the Google event color is unknown or missing', () => {
    for (const googleEventColorId of ['12', null, undefined]) {
      expect(findGoogleEventColor(googleEventColorId)).toBeUndefined()
      expect(resolveWorkplaceColor({ ...workplace, colorSyncMode: 'google_event_color', googleEventColorId }))
        .toMatchObject({ displayHex: '#039be5', googleEventColorId: '7', syncsColorToGoogle: true })
    }
  })

  it('uses the workplace app color without syncing it', () => {
    expect(resolveWorkplaceColor({ ...workplace, colorSyncMode: 'app_only', googleEventColorId: '10' }, connected))
      .toMatchObject({ displayHex: workplace.color, mode: 'app_only', googleEventColorId: null, syncsColorToGoogle: false })
  })
})

describe('resolveShiftColor', () => {
  it('inherits the workplace settings without a shift mode', () => {
    const googleWorkplace = { ...workplace, colorSyncMode: 'google_event_color', googleEventColorId: '10' } as const
    expect(resolveShiftColor({ colorSyncMode: null, googleEventColorId: '11', appColor: '#0f766e' }, googleWorkplace))
      .toEqual(resolveWorkplaceColor(googleWorkplace))
  })

  it('overrides the calendar default with a Google event color', () => {
    expect(resolveShiftColor({ colorSyncMode: 'google_event_color', googleEventColorId: '11' }, workplace, connected))
      .toMatchObject({ displayHex: '#d50000', mode: 'google_event_color', googleEventColorId: '11',
        isOverriddenByShift: true, syncsColorToGoogle: true })
  })

  it('overrides the calendar default with an app-only color and falls back to the workplace color when missing', () => {
    expect(resolveShiftColor({ colorSyncMode: 'app_only', appColor: '#0f766e' }, workplace, connected))
      .toMatchObject({ displayHex: '#0f766e', mode: 'app_only', googleEventColorId: null,
        isOverriddenByShift: true, syncsColorToGoogle: false })
    expect(resolveShiftColor({ colorSyncMode: 'app_only', appColor: null }, workplace, connected).displayHex)
      .toBe(workplace.color)
  })

  it('overrides an app-only workplace with the calendar default', () => {
    expect(resolveShiftColor({ colorSyncMode: 'calendar_default' }, { ...workplace, colorSyncMode: 'app_only' }, connected))
      .toMatchObject({ displayHex: '#3f51b5', mode: 'calendar_default', googleEventColorId: null,
        isOverriddenByShift: true, syncsColorToGoogle: false })
  })
})
