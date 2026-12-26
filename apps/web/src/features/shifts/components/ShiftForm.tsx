import { ChevronDown } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { useState, type FormEvent, type ReactNode } from 'react'
import {
  createShiftSchema, createShiftSeriesSchema, resolveShiftColor, resolveShiftRules,
  type CalendarConnection, type ColorSyncMode, type SeriesChangeInput, type SeriesChangeScope,
  type Shift, type ShiftBreak, type ShiftPattern, type Workplace,
} from '@shiftwithme/domain'
import { useWageRates } from '@/features/workplaces/api/useWorkplaces'
import { date, errorMessage, minutes, optionalNumber, shiftLabels, time, weekdays, yen } from '@/shared/lib/format'
import { Button } from '@/shared/ui/Button'
import { AppColorPicker, ColorDot, GoogleColorPicker } from '@/shared/ui/ColorSwatches'
import { GoogleCalendarLogo } from '@/shared/ui/BrandLogos'
import { ChoiceChip } from '@/shared/ui/ChoiceChip'
import { SegmentedControl } from '@/shared/ui/SegmentedControl'
import { Feedback } from '@/shared/ui/Feedback'
import { CheckField, Field, SelectField } from '@/shared/ui/Fields'
import { ShiftPatternBar, WorkplacePills } from './ShiftPatternBar'
import {
  useApplySeries, useCancelShift, useCreateSeries, useCreateShift, useDeleteShift, usePreviewSeries, useUpdateShift,
} from '../api/useShifts'

const scopes = {
  this_only: 'この日だけ', this_and_following: 'この日以降', all: 'シリーズ全体',
} satisfies Record<SeriesChangeScope, string>
const shiftKinds = [{ value: 'single', label: '単発' }, { value: 'recurring', label: '定期' }] as const
const scopeOptions = (Object.keys(scopes) as SeriesChangeScope[]).map((value) => ({ value, label: scopes[value] }))

const colorModes = [
  ['inherit', '勤務先の設定を使う'],
  ['calendar_default', 'Google カレンダーの色を使う'],
  ['google_event_color', 'Google カレンダーの予定の色も変える'],
  ['app_only', 'アプリ内のみ色を変える'],
] as const

function Expandable({ label, open, onToggle, children, preview }: {
  label: string
  open: boolean
  onToggle: () => void
  children: ReactNode
  preview?: ReactNode
}) {
  return <div className="border-t border-stone-200">
    <Button variant="ghost" className="w-full justify-between px-0 text-left" aria-expanded={open} onClick={onToggle}>
      <span className="flex items-center gap-2">{preview}{label}</span><ChevronDown size={16} aria-hidden="true" className={open ? 'rotate-180' : ''} />
    </Button>
    <div hidden={!open} className="space-y-2 pb-2">{children}</div>
  </div>
}

function BreakInputs({ intervals, onChange }: { intervals: ShiftBreak[]; onChange: (value: ShiftBreak[]) => void }) {
  return <>
    {intervals.map((interval, index) => <div key={interval.id} className="grid grid-cols-2 gap-x-2 border-b border-stone-200 pb-2">
      <div className="min-w-0">
        <Field label={`休憩 ${index + 1} 開始`} type="time" name={`breakStart-${interval.id}`}
          defaultValue={time(interval.startMinuteFromShiftDate % 1440)} required />
        <CheckField label="翌日開始" name={`breakStartNext-${interval.id}`} defaultChecked={interval.startMinuteFromShiftDate >= 1440} />
      </div>
      <div className="min-w-0">
        <Field label={`休憩 ${index + 1} 終了`} type="time" name={`breakEnd-${interval.id}`}
          defaultValue={time(interval.endMinuteFromShiftDate % 1440)} required />
        <CheckField label="翌日終了" name={`breakEndNext-${interval.id}`} defaultChecked={interval.endMinuteFromShiftDate >= 1440} />
      </div>
      <Button variant="ghost" className="col-span-2 justify-self-end text-rose-800"
        onClick={() => onChange(intervals.filter((item) => item.id !== interval.id))}>休憩 {index + 1} を削除</Button>
    </div>)}
    <Button onClick={() => onChange([...intervals, {
      id: crypto.randomUUID(), startMinuteFromShiftDate: 720, endMinuteFromShiftDate: 750,
    }])}>休憩時間帯を追加</Button>
  </>
}

export function ShiftForm({ shift, initialDate, workplaces, calendar, onSaved }: {
  shift?: Shift
  initialDate: string
  workplaces: Workplace[]
  calendar?: CalendarConnection
  onSaved: (message: string) => void
}) {
  const available = workplaces.filter((item) => !item.archivedAt || item.id === shift?.workplaceId)
  const [workplaceId, setWorkplaceId] = useState(shift?.workplaceId ?? '')
  const [workOn, setWorkOn] = useState(initialDate)
  const [recurring, setRecurring] = useState(false)
  const [scope, setScope] = useState<SeriesChangeScope>('this_only')
  const [pattern, setPattern] = useState<ShiftPattern>()
  const [timingVersion, setTimingVersion] = useState(0)
  const [breakMinutes, setBreakMinutes] = useState(String(shift?.breakMinutes ?? 0))
  const [intervals, setIntervals] = useState<ShiftBreak[]>(shift?.breaks ?? [])
  const [showBreaks, setShowBreaks] = useState(Boolean(shift?.breaks.length))
  const [showColor, setShowColor] = useState(false)
  const [colorMode, setColorMode] = useState<ColorSyncMode | 'inherit'>(shift?.colorSyncMode ?? 'inherit')
  const [googleColor, setGoogleColor] = useState(shift?.googleEventColorId ?? '7')
  const [appColor, setAppColor] = useState(shift?.appColor ?? '')
  const [status, setStatus] = useState(shift?.status ?? 'scheduled')
  const [endRule, setEndRule] = useState('count')
  const [validation, setValidation] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const create = useCreateShift()
  const update = useUpdateShift()
  const cancel = useCancelShift()
  const remove = useDeleteShift()
  const series = useCreateSeries()
  const preview = usePreviewSeries()
  const apply = useApplySeries()
  const operations = [create, update, cancel, remove, series, preview, apply]
  const busy = operations.some((item) => item.isPending)
  const error = operations.find((item) => item.error)?.error
  const workplace = available.find((item) => item.id === workplaceId) ?? available[0]
  const rates = useWageRates(workplace?.id ?? '')
  const moved = Boolean(shift && (shift.workplaceId !== workplace?.id || shift.workOn !== workOn))
  const seriesWide = Boolean(shift?.seriesId && !moved && scope !== 'this_only')
  const effectiveRate = shift && !moved ? resolveShiftRules({ ...shift, status }, rates.data ?? [], []).rate :
    rates.data?.reduce<(typeof rates.data)[number] | undefined>((latest, rate) =>
      rate.effectiveFrom <= workOn && (!latest || rate.effectiveFrom > latest.effectiveFrom) ? rate : latest, undefined)
  const isDailyUnit = effectiveRate?.payType === 'daily_unit'
  const timing = pattern ?? shift
  const resolvedAppColor = appColor || workplace?.color || '#0f766e'
  const colorFields = {
    colorSyncMode: colorMode === 'inherit' ? null : colorMode,
    googleEventColorId: colorMode === 'google_event_color' ? googleColor : null,
    appColor: colorMode === 'app_only' ? resolvedAppColor : null,
  }
  const color = workplace && resolveShiftColor(colorFields, workplace, calendar)

  function clearPreview() {
    if (preview.status !== 'idle') preview.reset()
    if (apply.isError) apply.reset()
    setValidation('')
  }

  function selectWorkplace(id: string) {
    setWorkplaceId(id)
    setPattern(undefined)
    setScope('this_only')
    clearPreview()
  }

  function selectPattern(item: ShiftPattern) {
    selectWorkplace(item.workplaceId)
    setPattern(item)
    setTimingVersion((version) => version + 1)
    setBreakMinutes(String(item.breakMinutes))
    setIntervals([])
    setShowBreaks(false)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!workplace) return
    clearPreview()
    create.reset()
    update.reset()
    series.reset()
    const form = new FormData(event.currentTarget)
    const allowPartial = form.has('overlap')
    const breaks = intervals.map(({ id }) => ({
      id,
      startMinuteFromShiftDate: minutes(String(form.get('breakStart-' + id))) + (form.has('breakStartNext-' + id) ? 1440 : 0),
      endMinuteFromShiftDate: minutes(String(form.get('breakEnd-' + id))) + (form.has('breakEndNext-' + id) ? 1440 : 0),
    }))
    const fields = {
      ...colorFields, workplaceId: workplace.id, breaks,
      startMinute: minutes(String(form.get('start'))), endMinute: minutes(String(form.get('end'))),
      endDayOffset: form.has('nextDay') ? 1 : 0,
      breakMinutes: breaks.length ? breaks.reduce((sum, item) => sum + item.endMinuteFromShiftDate - item.startMinuteFromShiftDate, 0) :
        Number(breakMinutes),
      unitCount: isDailyUnit ? Number(form.get('unitCount')) : 1,
    }
    if (recurring) {
      const parsed = createShiftSeriesSchema.safeParse({
        ...fields, startOn: workOn, weekdays: form.getAll('weekdays').map(Number),
        intervalWeeks: optionalNumber(form, 'intervalWeeks'), occurrencesCount: optionalNumber(form, 'occurrencesCount'),
        endOn: form.get('endOn') || undefined,
      })
      if (!parsed.success) return setValidation(errorMessage(parsed.error))
      series.mutate({ input: parsed.data, allowPartial }, { onSuccess: () => onSaved('定期シフトを登録しました。') })
      return
    }
    const parsed = createShiftSchema.safeParse({ ...fields, workOn, status, note: form.get('note') ?? '' })
    if (!parsed.success) return setValidation(errorMessage(parsed.error))
    const input = parsed.data
    if (shift?.seriesId && !moved) {
      const change: SeriesChangeInput['change'] = {}
      const keys = ['startMinute', 'endMinute', 'endDayOffset', 'unitCount', 'breakMinutes', 'note', 'status',
        'colorSyncMode', 'googleEventColorId', 'appColor'] as const
      for (const key of keys) {
        if ((input[key] ?? null) !== (shift[key] ?? null)) Object.assign(change, { [key]: input[key] })
      }
      if (JSON.stringify(input.breaks) !== JSON.stringify(shift.breaks) || change.breakMinutes !== undefined) {
        change.breaks = input.breaks
        change.breakMinutes = input.breakMinutes
      }
      preview.mutate({ id: shift.id, input: { scope, change } })
    } else if (shift) {
      update.mutate({ id: shift.id, input: { ...input, revision: shift.revision }, allowPartial },
        { onSuccess: () => onSaved('シフトを更新しました。') })
    } else {
      create.mutate({ input, allowPartial }, { onSuccess: () => onSaved('シフトを登録しました。') })
    }
  }

  function confirmSeries(allowPartial: boolean) {
    if (!preview.data || !preview.variables || !shift) return
    const revisions = Object.fromEntries(preview.data.changedShifts.map((item) => [item.id, item.revision]))
    revisions[shift.id] = shift.revision
    apply.mutate({ id: shift.id, input: preview.variables.input, revisions, allowPartial },
      { onSuccess: (items) => onSaved(items.length + ' 件のシフトを更新しました。') })
  }

  if (available.length === 0) return <div className="space-y-2">
    <p className="text-sm text-stone-600">登録できる勤務先がありません。</p>
    <Link to="/workplaces" className="inline-flex min-h-11 items-center rounded-lg bg-zinc-900 px-3 text-sm font-medium text-white">
      勤務先を管理
    </Link>
  </div>

  return <form onSubmit={submit} onChange={clearPreview} className="space-y-3">
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      <ShiftPatternBar workplaces={available} calendar={calendar} value={pattern?.id} onSelect={selectPattern} />
      {!shift && <SegmentedControl label="シフトの種類" options={shiftKinds} value={recurring ? 'recurring' : 'single'}
        onChange={(value) => setRecurring(value === 'recurring')} />}
      <WorkplacePills workplaces={available} calendar={calendar} value={workplace?.id ?? ''} onSelect={selectWorkplace} />
      {shift && <Field label="勤務日" type="date" value={workOn} required onChange={(event) => {
        setWorkOn(event.target.value)
        setScope('this_only')
      }} />}
      <div key={timingVersion} className="grid grid-cols-2 items-start gap-2">
        <Field label="開始" type="time" name="start" defaultValue={time(timing?.startMinute ?? 540)} required />
        <div className="min-w-0">
          <Field label="終了" type="time" name="end" defaultValue={time(timing?.endMinute ?? 1020)} required />
          <CheckField label="翌日" name="nextDay" defaultChecked={timing?.endDayOffset === 1} />
        </div>
        {isDailyUnit && <Field label="回数（コマ数）" type="number" name="unitCount" min="1" defaultValue={timing?.unitCount ?? 1} required />}
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-1" role="group" aria-label="休憩時間の候補">
          {[0, 30, 45, 60].map((value) => <ChoiceChip key={value} selected={!intervals.length && Number(breakMinutes) === value} onClick={() => {
              setIntervals([])
              setBreakMinutes(String(value))
              clearPreview()
            }}>{value ? value + '分' : '休憩なし'}</ChoiceChip>)}
        </div>
        {!intervals.length && <Field label="休憩時間（分）" type="number" min="0" max="2879" value={breakMinutes}
          onChange={(event) => setBreakMinutes(event.target.value)} required />}
      </div>
      <Expandable label="休憩時間帯を指定" open={showBreaks} onToggle={() => setShowBreaks(!showBreaks)}>
        <BreakInputs intervals={intervals} onChange={(value) => { setIntervals(value); clearPreview() }} />
      </Expandable>
      {color && <Expandable label="この予定の色" preview={<ColorDot hex={color.displayHex} />} open={showColor} onToggle={() => setShowColor(!showColor)}>
        <fieldset className="divide-y divide-stone-100">
          <legend className="sr-only">色の設定方法</legend>
          {colorModes.map(([mode, label]) => <label key={mode} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <input type="radio" name="colorMode" value={mode} checked={colorMode === mode} className="w-4 shrink-0 accent-teal-700"
              onChange={() => setColorMode(mode)} />{mode === 'calendar_default' || mode === 'google_event_color' ? <GoogleCalendarLogo /> : null}{label}
          </label>)}
        </fieldset>
        {colorMode === 'google_event_color' && <GoogleColorPicker value={googleColor}
          onChange={(value) => { setGoogleColor(value); clearPreview() }} />}
        {colorMode === 'app_only' && <AppColorPicker value={resolvedAppColor}
          onChange={(value) => { setAppColor(value); clearPreview() }} />}
      </Expandable>}
      {!recurring && <Field label="メモ（任意）" name="note" defaultValue={shift?.note ?? ''} />}
      {shift?.seriesId && !moved && <SegmentedControl label="変更範囲" value={scope} options={scopeOptions}
        onChange={(key) => {
          setScope(key)
          if (key !== 'this_only' && status === 'worked') setStatus(shift.status)
          clearPreview()
        }} />}
      {!recurring && (!seriesWide || shift?.status !== 'worked') && <SelectField label="勤務状態" value={status}
        onChange={(event) => setStatus(event.target.value as Shift['status'])}>
        {Object.entries(shiftLabels).filter(([key]) => !seriesWide || key !== 'worked').map(([key, label]) =>
          <option key={key} value={key}>{label}</option>)}
      </SelectField>}
      {recurring && <>
        <fieldset className="flex flex-wrap gap-x-3 border-t border-stone-200 pt-1">
          <legend className="pr-2 text-sm font-semibold">勤務する曜日</legend>
          {weekdays.map((day, index) => <CheckField key={day} label={day} name="weekdays" value={index}
            defaultChecked={new Date(initialDate).getUTCDay() === index} />)}
        </fieldset>
        <div className="grid grid-cols-2 gap-2">
          <Field label="何週間ごと" type="number" name="intervalWeeks" min="1" defaultValue={1} required />
          <SelectField label="終了条件" value={endRule} onChange={(event) => setEndRule(event.target.value)}>
            <option value="count">回数で指定</option><option value="date">日付で指定</option>
          </SelectField>
        </div>
        {endRule === 'count' ? <Field label="回数（最大52回）" type="number" name="occurrencesCount" min="1" max="52" defaultValue={4} required /> :
          <Field label="終了日（開始日から6か月以内）" type="date" name="endOn" min={initialDate} required />}
      </>}
      <CheckField label="時間が重なるシフトの登録を許可" name="overlap" />
      <Button type="submit" variant={preview.data ? 'secondary' : 'primary'} className="w-full" disabled={rates.isPending || rates.isError}>
        {shift?.seriesId && !moved ? '変更内容を確認' : shift ? 'シフトを保存' : 'シフトを登録'}
      </Button>
    </fieldset>
    {preview.data && <section className="space-y-2 border-t border-stone-200 pt-3">
      <h2 className="section-title">変更内容</h2>
      <p className="flex flex-wrap gap-x-3 text-sm"><span>変更 {preview.data.changedCount} 件</span><span>保護 {preview.data.protectedCount} 件</span></p>
      <p className="flex flex-wrap gap-x-3 text-sm">
        <span>給与見込み {yen(preview.data.beforeEstimatedGrossYen)} → {yen(preview.data.afterEstimatedGrossYen)}</span>
        <span>差額 {yen(preview.data.differenceYen)}</span>
      </p>
      {preview.data.affectedDates.length > 0 && <ul className="max-h-24 overflow-auto text-xs text-stone-600">
        {preview.data.affectedDates.map((day) => <li key={day}>{date(day)}</li>)}
      </ul>}
      <Button variant="primary" className="w-full" disabled={busy || preview.data.changedCount === 0} onClick={(event) => {
        if (event.currentTarget.form) confirmSeries(new FormData(event.currentTarget.form).has('overlap'))
      }}>変更を確定</Button>
    </section>}
    {shift && <div className="flex flex-wrap gap-1 border-t border-stone-200 pt-2">
      {shift.status !== 'cancelled' && <Button variant="ghost" className="text-rose-800" disabled={busy} onClick={() => cancel.mutate(
        { id: shift.id, revision: shift.revision }, { onSuccess: () => onSaved('シフトを取り消しました。') },
      )}>シフトを取り消す</Button>}
      {!shift.seriesId && <Button variant="ghost" className="text-rose-800" disabled={busy} onClick={() => {
        if (!confirmDelete) return setConfirmDelete(true)
        remove.mutate({ id: shift.id, revision: shift.revision }, { onSuccess: () => onSaved('シフトを削除しました。') })
      }}>{confirmDelete ? 'シフトの削除を確定' : 'シフトを削除'}</Button>}
      {confirmDelete && <Button variant="ghost" disabled={busy} onClick={() => setConfirmDelete(false)}>シフトの削除をやめる</Button>}
    </div>}
    <Feedback error={rates.error ?? error} message={validation} />
  </form>
}
