import { useState, type FormEvent } from 'react'
import {
  createWorkplaceSchema, payPolicySchema, wageRateSchema, resolveWorkplaceColor, type ColorSyncMode, type PayType, type WageRate, type Weekday, type Workplace,
} from '@shiftwithme/domain'
import { date, todayOn, errorMessage, minutes, optionalNumber, time, weekdays, yen } from '@/shared/lib/format'
import { useCalendarConnection } from '@/features/integrations/api/useIntegrations'
import { AppColorPicker, ColorDot, GoogleColorPicker } from '@/shared/ui/ColorSwatches'
import { Button } from '@/shared/ui/Button'
import { GoogleCalendarLogo } from '@/shared/ui/BrandLogos'
import { SegmentedControl } from '@/shared/ui/SegmentedControl'
import { Skeleton } from '@/shared/ui/Skeleton'
import { Feedback } from '@/shared/ui/Feedback'
import { CheckField, Field, SelectField } from '@/shared/ui/Fields'
import { ModalDialog } from '@/shared/ui/ModalDialog'
import { useArchiveWorkplace, useCreatePayPolicy, useCreateWageRate, useCreateWorkplace, usePayPolicies, useUpdateWorkplace, useWageRates } from '../api/useWorkplaces'

export const payTypes: Record<PayType, string> = {
  base_hourly: '基本時給', weekday_hourly: '曜日別時給', timeband_hourly: '時間帯別時給', daily_unit: '日給またはコマ給',
}
const transportUnits = { per_shift: 'シフトごと', per_work_day: '出勤日ごと', per_period: '給与期間ごと' }
const weekDays: Weekday[] = [0, 1, 2, 3, 4, 5, 6]
const days = Array.from({ length: 28 }, (_, index) => index + 1).concat(31)

function WageValues({ rate }: { rate: WageRate }) {
  return <div className="flex flex-wrap gap-x-3 gap-y-1">
    {rate.baseHourlyYen !== undefined && <span>基本 {yen(rate.baseHourlyYen)}</span>}
    {rate.unitYen !== undefined && <span>単価 {yen(rate.unitYen)}</span>}
    {rate.holidayBonusYen !== undefined && <span>休日手当 {yen(rate.holidayBonusYen)}</span>}
    {rate.weekdayRates && Object.entries(rate.weekdayRates).map(([day, amount]) =>
      <span key={day}>{day === 'holiday' ? '祝日' : weekdays[Number(day)] + '曜'} {yen(amount)}</span>)}
    {rate.timebandRates?.map((band) => <span key={band.startMinute}>
      {time(band.startMinute)}〜{time(band.endMinute)} {yen(band.hourlyYen)}
    </span>)}
  </div>
}

function Basics({ workplace, onSaved }: { workplace?: Workplace; onSaved: (message: string, newId?: string) => void }) {
  const create = useCreateWorkplace()
  const update = useUpdateWorkplace()
  const archive = useArchiveWorkplace()
  const busy = create.isPending || update.isPending || archive.isPending
  const calendar = useCalendarConnection()
  const [colorSyncMode, setColorSyncMode] = useState<ColorSyncMode>(workplace?.colorSyncMode ?? 'calendar_default')
  const [color, setColor] = useState(workplace?.color ?? '#0f766e')
  const [googleColor, setGoogleColor] = useState(workplace?.googleEventColorId ?? '7')
  const googleEventColorId = colorSyncMode === 'google_event_color' ? googleColor : null
  const resolved = resolveWorkplaceColor({ color, colorSyncMode, googleEventColorId }, calendar.data)
  const [validation, setValidation] = useState('')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const result = createWorkplaceSchema.safeParse({
      ...Object.fromEntries(form),
      cutoffDay: Number(form.get('cutoffDay')), payDay: Number(form.get('payDay')),
      payMonthOffset: Number(form.get('payMonthOffset')), timezone: workplace?.timezone,
      colorSyncMode, color, googleEventColorId,
    })
    if (!result.success) return setValidation(errorMessage(result.error))
    setValidation('')
    if (workplace) update.mutate({ id: workplace.id, input: { ...result.data, revision: workplace.revision } },
      { onSuccess: () => onSaved('勤務先を更新しました。') })
    else create.mutate(result.data, { onSuccess: (created) => onSaved('勤務先を追加しました。', created.id) })
  }
  return <form onSubmit={submit}>
    <fieldset disabled={busy} className="min-w-0 space-y-4">
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="勤務先名" name="name" defaultValue={workplace?.name} required />
      <SelectField label="締め日" name="cutoffDay" defaultValue={workplace?.cutoffDay ?? 31}>
        {days.map((day) => <option key={day} value={day}>{day === 31 ? '月末' : day + '日'}</option>)}
      </SelectField>
      <SelectField label="給料日" name="payDay" defaultValue={workplace?.payDay ?? 25}>
        {days.map((day) => <option key={day} value={day}>{day === 31 ? '月末' : day + '日'}</option>)}
      </SelectField>
      <SelectField label="支給月" name="payMonthOffset" defaultValue={workplace?.payMonthOffset ?? 1}>
        <option value="0">締め月</option><option value="1">翌月</option><option value="2">翌々月</option>
      </SelectField>
      <SelectField label="土日祝の給料日調整" name="paydayAdjustment" defaultValue={workplace?.paydayAdjustment ?? 'none'}>
        <option value="none">調整なし</option><option value="previous_business_day">前営業日</option><option value="next_business_day">翌営業日</option>
      </SelectField>
      <SelectField label="端数処理の単位" name="roundingUnit" defaultValue={workplace?.roundingUnit ?? 'per_shift'}>
        <option value="per_shift">シフトごと</option><option value="per_period">給与期間ごと</option>
      </SelectField>
      <SelectField label="円未満の端数処理" name="roundingMethod" defaultValue={workplace?.roundingMethod ?? 'floor'}>
        <option value="floor">切り捨て</option><option value="round">四捨五入</option><option value="ceil">切り上げ</option>
      </SelectField>
    </div>
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">勤務先の色</legend>
      <div className="divide-y divide-stone-100">
        {([
          ['calendar_default', 'Google カレンダーの色を使う'],
          ['google_event_color', 'Google カレンダーの予定の色も変える'],
          ['app_only', 'Google カレンダーの色を変えずにアプリ内のみ変える'],
        ] as const).map(([mode, label]) => <label key={mode} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
          <input type="radio" name="workplaceColorMode" checked={colorSyncMode === mode} className="w-4 shrink-0 accent-teal-700"
            onChange={() => setColorSyncMode(mode)} />
          {mode !== 'app_only' && <GoogleCalendarLogo />}
          <span className="flex-1">{label}</span>
          {colorSyncMode === mode && <ColorDot hex={resolved.displayHex} />}
        </label>)}
      </div>
      {colorSyncMode === 'google_event_color' && <GoogleColorPicker value={googleColor} onChange={setGoogleColor} />}
      {colorSyncMode === 'app_only' && <AppColorPicker value={color} onChange={setColor} />}
    </fieldset>
    <div className="flex flex-wrap gap-2">
      <Button type="submit" variant="primary">{workplace ? '勤務先を保存' : '勤務先を追加'}</Button>
      {workplace && <Button variant="ghost" onClick={() => archive.mutate({
        id: workplace.id, revision: workplace.revision, archived: !workplace.archivedAt,
      }, { onSuccess: () => onSaved(workplace.archivedAt ? '勤務先を復元しました。' : '勤務先をアーカイブしました。') })}>
        {workplace.archivedAt ? '勤務先を復元' : '勤務先をアーカイブ'}
      </Button>}
    </div>
    <Feedback error={create.error ?? update.error ?? archive.error ?? calendar.error} message={validation} />
    </fieldset>
  </form>
}

function WageRules({ workplace }: { workplace: Workplace }) {
  const rates = useWageRates(workplace.id)
  const create = useCreateWageRate()
  const [payType, setPayType] = useState<PayType>('base_hourly')
  const [bands, setBands] = useState([0])
  const [nextBand, setNextBand] = useState(1)
  const [validation, setValidation] = useState('')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const result = wageRateSchema.safeParse({
      workplaceId: workplace.id, effectiveFrom: form.get('effectiveFrom'), payType,
      baseHourlyYen: optionalNumber(form, 'baseHourlyYen'),
      unitYen: optionalNumber(form, 'unitYen'), holidayBonusYen: optionalNumber(form, 'holidayBonusYen'),
      weekdayRates: Object.fromEntries([...weekDays, 'holiday'].map((day) => [day, optionalNumber(form, String(day))])),
      timebandRates: payType === 'timeband_hourly' ? bands.map((id) => ({
        startMinute: minutes(String(form.get('start' + id))),
        endMinute: form.has('midnight' + id) ? 1440 : minutes(String(form.get('end' + id))),
        hourlyYen: optionalNumber(form, 'rate' + id),
      })) : undefined,
    })
    if (!result.success) return setValidation(errorMessage(result.error))
    setValidation('')
    create.mutate(result.data)
  }
  return <div className="space-y-4">
    {rates.isPending ? <Skeleton className="h-20" /> : Boolean(rates.data?.length) && <section>
      <h2 className="section-title">給与単価の履歴</h2>
      <ul className="divide-y divide-stone-200/80">
        {rates.data?.map((rate) => <li key={rate.id} className="space-y-1 py-3 text-sm">
          <div className="flex flex-wrap gap-x-3 font-medium">
            <span>{date(rate.effectiveFrom)}から</span><span>{payTypes[rate.payType]}</span>
          </div>
          <WageValues rate={rate} />
        </li>)}
      </ul>
    </section>}
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="適用開始日" type="date" name="effectiveFrom" defaultValue={todayOn()} required />
        <SelectField label="給与形態" value={payType} onChange={(e) => setPayType(e.target.value as PayType)}>
          {Object.entries(payTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </SelectField>
        {payType !== 'daily_unit' && <Field label={payType === 'base_hourly' ? '基本時給（円）' : '補完用の基本時給（円、任意）'}
          type="number" name="baseHourlyYen" min="0" required={payType === 'base_hourly'} />}
        {payType === 'daily_unit' && <>
          <Field label="日給またはコマ単価（円）" type="number" name="unitYen" min="0" required />
          <Field label="休日手当（円、任意）" type="number" name="holidayBonusYen" min="0" />
        </>}
        {payType === 'weekday_hourly' && [...weekDays, 'holiday' as const].map((day) =>
          <Field key={day} label={(day === 'holiday' ? '祝日' : weekdays[day] + '曜日') + 'の時給（円）'} type="number" name={String(day)} min="0" />)}
      </div>
      {payType === 'timeband_hourly' && <div className="space-y-2">
        {bands.map((id, index) => <fieldset key={id} className="space-y-2">
          <legend className="px-1 text-sm font-semibold">時間帯 {index + 1}</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            <Field label="開始時刻" type="time" name={'start' + id} required />
            <Field label="終了時刻" type="time" name={'end' + id} defaultValue="00:00" required />
            <Field label="時給（円）" type="number" name={'rate' + id} min="0" required />
          </div>
          <CheckField label="終了を24:00にする" name={'midnight' + id} />
          {bands.length > 1 && <Button variant="ghost" onClick={() => setBands(bands.filter((band) => band !== id))}>この時間帯を削除</Button>}
        </fieldset>)}
        <Button onClick={() => { setBands([...bands, nextBand]); setNextBand(nextBand + 1) }}>時間帯を追加</Button>
      </div>}
      <Button type="submit" variant="primary" disabled={create.isPending}>給与単価を登録</Button>
      <Feedback error={rates.error ?? create.error} message={validation || (create.isSuccess ? '給与単価を登録しました。' : undefined)} />
    </form>
  </div>
}

function PayRules({ workplace }: { workplace: Workplace }) {
  const policies = usePayPolicies(workplace.id)
  const create = useCreatePayPolicy()
  const [validation, setValidation] = useState('')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const result = payPolicySchema.safeParse({
      ...Object.fromEntries(form), workplaceId: workplace.id,
      transportYen: optionalNumber(form, 'transportYen'), transportCapYen: optionalNumber(form, 'transportCapYen'),
      nightStartMinute: minutes(String(form.get('nightStart'))), nightEndMinute: minutes(String(form.get('nightEnd'))),
      nightPremiumPercent: optionalNumber(form, 'nightPremiumPercent'), holidayPremiumPercent: optionalNumber(form, 'holidayPremiumPercent'),
      holidayWeekdays: form.getAll('holidayWeekdays').map(Number), includeJapaneseHolidays: form.has('includeJapaneseHolidays'),
    })
    if (!result.success) return setValidation(errorMessage(result.error))
    setValidation('')
    create.mutate(result.data)
  }
  return <div className="space-y-4">
    {policies.isPending ? <Skeleton className="h-24" /> : Boolean(policies.data?.length) && <section>
      <h2 className="section-title">手当ルールの履歴</h2>
      <ul className="divide-y divide-stone-200/80">
        {policies.data?.map((policy) => <li key={policy.id} className="space-y-1 py-3 text-sm">
          <strong>{date(policy.effectiveFrom)}から</strong>
          <div className="flex flex-wrap gap-x-3">
            <span>交通費 {yen(policy.transportYen)}（{transportUnits[policy.transportUnit]}）</span>
            {policy.transportCapYen !== undefined && <span>上限 {yen(policy.transportCapYen)}</span>}
          </div>
          <p>深夜 {time(policy.nightStartMinute)}〜{time(policy.nightEndMinute)} +{policy.nightPremiumPercent}%</p>
          <div className="flex flex-wrap gap-x-2">
            <span>休日 +{policy.holidayPremiumPercent}%</span>
            {policy.holidayWeekdays.map((day) => <span key={day}>{weekdays[day]}曜</span>)}
            {policy.includeJapaneseHolidays && <span>日本の祝日</span>}
          </div>
        </li>)}
      </ul>
    </section>}
    <form className="space-y-3" onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="適用開始日" type="date" name="effectiveFrom" defaultValue={todayOn()} required />
        <SelectField label="交通費の支給単位" name="transportUnit">
          {Object.entries(transportUnits).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </SelectField>
        <Field label="交通費（円）" type="number" name="transportYen" defaultValue={0} min="0" required />
        <Field label="給与期間あたりの交通費上限（円、任意）" type="number" name="transportCapYen" min="0" />
        <Field label="深夜開始時刻" type="time" name="nightStart" defaultValue="22:00" required />
        <Field label="深夜終了時刻" type="time" name="nightEnd" defaultValue="05:00" required />
        <Field label="深夜割増率（％）" type="number" name="nightPremiumPercent" min="0" defaultValue={25} required />
        <Field label="休日割増率（％）" type="number" name="holidayPremiumPercent" min="0" defaultValue={0} required />
      </div>
      <fieldset className="space-y-2"><legend className="px-1 text-sm font-semibold">割増対象の休日</legend>
        <div className="flex flex-wrap gap-x-3">
          {weekDays.map((day) => <CheckField key={day} label={weekdays[day] + '曜'} name="holidayWeekdays" value={day} />)}
          <CheckField label="日本の祝日" name="includeJapaneseHolidays" />
        </div>
      </fieldset>
      <Button type="submit" variant="primary" disabled={create.isPending}>手当ルールを登録</Button>
      <Feedback error={policies.error ?? create.error} message={validation || (create.isSuccess ? '手当ルールを登録しました。' : undefined)} />
    </form>
  </div>
}

export type WorkplaceSection = '基本情報' | '給与単価' | '手当ルール'

export function WorkplaceDialog({ workplace, initialSection, onClose, onSaved }: {
  workplace?: Workplace
  initialSection: WorkplaceSection
  onClose: () => void
  onSaved: (message: string, newId?: string) => void
}) {
  const [section, setSection] = useState(initialSection)
  const sections: WorkplaceSection[] = ['基本情報', '給与単価', '手当ルール']
  return <ModalDialog title={workplace?.name ?? '新しい勤務先'} onClose={onClose}>
    {workplace && <div className="mb-6">
      <SegmentedControl label="勤務先の設定項目" options={sections.map((value) => ({ value, label: value }))}
        value={section} onChange={setSection} />
    </div>}
    {section === '基本情報' && <Basics workplace={workplace} onSaved={onSaved} />}
    {section === '給与単価' && workplace && <WageRules workplace={workplace} />}
    {section === '手当ルール' && workplace && <PayRules workplace={workplace} />}
  </ModalDialog>
}
