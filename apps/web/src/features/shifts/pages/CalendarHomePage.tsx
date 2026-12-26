import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { flushSync } from 'react-dom'
import { isJapaneseHoliday, resolveShiftColor, type CreateShiftInput, type PeriodSummary, type Shift, type ShiftPattern } from '@shiftwithme/domain'
import { useCalendarConnection } from '@/features/integrations/api/useIntegrations'
import { useMonthSummaries, usePayPeriods } from '@/features/payroll/api/usePayroll'
import { useWorkplaces } from '@/features/workplaces/api/useWorkplaces'
import { dayLabel, monthLabel, moveMonth, time, todayOn, weekdays, yen } from '@/shared/lib/format'
import { Button } from '@/shared/ui/Button'
import { Feedback } from '@/shared/ui/Feedback'
import { CheckField } from '@/shared/ui/Fields'
import { ModalDialog } from '@/shared/ui/ModalDialog'
import { Skeleton } from '@/shared/ui/Skeleton'
import { ChoiceChip } from '@/shared/ui/ChoiceChip'
import { cn } from '@/shared/ui/cn'
import { useCreateBulk, usePreviewBulk, useShifts } from '../api/useShifts'
import { ShiftDaySheet } from '../components/ShiftDaySheet'
import { ShiftPatternBar, shiftTime, WorkplacePills } from '../components/ShiftPatternBar'

function calendarDays(month: string) {
  const first = new Date(month + '-01T00:00:00Z')
  const next = new Date(first)
  next.setUTCMonth(first.getUTCMonth() + 1)
  const count = (next.getTime() - first.getTime()) / 86400000
  const offset = first.getUTCDay()
  return Array.from({ length: Math.ceil((offset + count) / 7) * 7 }, (_, index) => {
    const day = new Date(first)
    day.setUTCDate(index - offset + 1)
    return day.getUTCFullYear() >= 1 && day.getUTCFullYear() <= 9999 ? day.toISOString().slice(0, 10) : null
  })
}

const compactTime = (minute: number) => minute % 60 ? time(minute) : String(Math.floor(minute / 60))

function ShiftStrip({ shift, name, hex, provisional }: { shift: Shift; name: string; hex: string; provisional: boolean }) {
  const cancelled = shift.status === 'cancelled'
  return <span title={name + ' ' + shiftTime(shift)} className={cn(
    'block min-w-0 rounded-full px-0.5 py-0.5 text-[9px] leading-[1.15] font-medium tabular-nums sm:text-[11px]',
    cancelled && 'text-stone-500 line-through',
  )} style={{
    backgroundColor: cancelled ? '#f5f5f4' : `color-mix(in srgb, ${hex} 16%, white)`,
  }}>
    <span className="flex min-w-0 items-center gap-0.5">
      <span className="truncate sm:hidden">{Array.from(name).slice(0, 2).join('')}</span>
      <span className="hidden truncate sm:inline">{name}</span>
      {provisional && <span className="shrink-0 rounded-full bg-amber-100 px-0.5 text-amber-900">暫定</span>}
    </span>
    <span className="sm:hidden">{compactTime(shift.startMinute)}-{shift.endDayOffset ? '翌' : ''}{compactTime(shift.endMinute)}</span>
    <span className="hidden truncate sm:block">{shiftTime(shift)}</span>
  </span>
}

export function CalendarHomePage() {
  const today = todayOn()
  const { month } = useSearch({ from: '/' })
  const navigate = useNavigate({ from: '/' })
  const setMonth = (month: string) => void navigate({ to: '/', search: { month } })
  const [openDay, setOpenDay] = useState<string>()
  const [batch, setBatch] = useState(false)
  const [filterId, setFilterId] = useState('')
  const [pattern, setPattern] = useState<ShiftPattern>()
  const [selected, setSelected] = useState(() => new Map<string, ShiftPattern>())
  const [confirming, setConfirming] = useState(false)
  const [message, setMessage] = useState('')
  const days = calendarDays(month)
  // The first and last calendar rows include dates from neighboring months.
  const visibleDays = days.filter((day) => day !== null)
  const end = new Date(visibleDays[visibleDays.length - 1] + 'T00:00:00Z')
  end.setUTCDate(end.getUTCDate() + 1)
  const shifts = useShifts({ startsOn: visibleDays[0],
    endsBefore: end.getUTCFullYear() > 9999 ? undefined : end.toISOString().slice(0, 10) })
  const workplaces = useWorkplaces()
  const periods = usePayPeriods()
  const calendar = useCalendarConnection()
  const summaries = useMonthSummaries('work_month', Number(month.slice(0, 4)))
  const preview = usePreviewBulk()
  const create = useCreateBulk()
  const workplaceById = new Map(workplaces.data?.map((item) => [item.id, item]))
  const activeWorkplaces = (workplaces.data ?? []).filter((item) => !item.archivedAt)
  const patternWorkplaces = filterId ? activeWorkplaces.filter((item) => item.id === filterId) : activeWorkplaces
  const provisional = new Set(periods.data?.flatMap(({ payroll }) => 'error' in payroll ? [] :
    payroll.lineItems.flatMap((line) => line.isProvisional && line.shiftId ? [line.shiftId] : [])))
  const shiftsByDay = new Map<string, Shift[]>()
  const paydaysByDay = new Map<string, PeriodSummary[]>()
  for (const shift of shifts.data ?? []) {
    const daily = shiftsByDay.get(shift.workOn) ?? []
    daily.push(shift)
    shiftsByDay.set(shift.workOn, daily)
  }
  for (const item of periods.data ?? []) {
    const day = item.period.expectedPayOn
    const daily = paydaysByDay.get(day) ?? []
    daily.push(item)
    paydaysByDay.set(day, daily)
  }
  const monthTotals = summaries.data?.filter((row) => row.month === month)
  const estimated = monthTotals?.some((row) => row.estimatedGrossYen === null) ? null :
    monthTotals?.reduce((sum, row) => sum + (row.estimatedGrossYen ?? 0), 0)
  const pending = [shifts, workplaces, periods, summaries, calendar].some((query) => query.isPending)
  const busy = preview.isPending || create.isPending
  const allowPartial = preview.variables?.allowPartialOverlap ?? false

  function tapDay(day: string) {
    setMessage('')
    if (!batch) {
      setOpenDay(day)
      return
    }
    if (!pattern && !selected.has(day)) {
      setMessage('シフトパターンを選んでください。')
      return
    }
    setSelected((previous) => {
      const next = new Map(previous)
      if (next.has(day)) next.delete(day)
      else if (pattern) next.set(day, pattern)
      return next
    })
  }

  function startPreview() {
    const rows: CreateShiftInput[] = [...selected].sort(([a], [b]) => a.localeCompare(b)).map(([workOn, item]) => ({
      workOn, workplaceId: item.workplaceId, startMinute: item.startMinute, endMinute: item.endMinute,
      endDayOffset: item.endDayOffset, breakMinutes: item.breakMinutes, unitCount: item.unitCount,
    }))
    create.reset()
    setConfirming(true)
    preview.mutate({ shifts: rows, allowPartialOverlap: false })
  }

  return <div className={cn('min-w-0', batch && 'pb-16')}>
    <header className="flex min-h-14 flex-wrap items-center justify-between gap-1 px-1 sm:px-0">
      <div className="flex min-w-0 items-center gap-0.5 sm:gap-2">
        <Button variant="ghost" aria-label="前の月を表示" disabled={month === '0001-01'} className="px-1" onClick={() => setMonth(moveMonth(month, -1))}>
          <ChevronLeft size={18} aria-hidden="true" />
        </Button>
        <h1 aria-live="polite" className="text-base font-bold whitespace-nowrap tabular-nums sm:text-xl">{monthLabel(month)}</h1>
        <Button variant="ghost" aria-label="次の月を表示" disabled={month === '9999-12'} className="px-1" onClick={() => setMonth(moveMonth(month, 1))}>
          <ChevronRight size={18} aria-hidden="true" />
        </Button>
        <Button variant="ghost" className="px-1 text-xs sm:px-3" onClick={() => setMonth(todayOn().slice(0, 7))}>今月を表示</Button>
      </div>
      <Button aria-pressed={batch} disabled={busy} variant="ghost" className="shrink-0 px-2 text-xs aria-pressed:bg-stone-200 sm:px-3 sm:text-sm"
        onClick={() => { setBatch(!batch); setMessage('') }}>まとめ入力</Button>
    </header>
    {pending ? <Skeleton className={days.length === 42 ? 'h-[33.5rem] sm:h-[47rem]' : days.length === 35 ? 'h-[28.75rem] sm:h-[40rem]' : 'h-96 sm:h-[33rem]'} /> : <>
      <Link to="/payroll" search={{ year: Number(month.slice(0, 4)), axis: 'work_month', view: 'monthly' }}
        className="flex min-h-11 items-center justify-between gap-2 bg-white px-3 text-sm hover:bg-stone-50">
        <span className="flex items-baseline gap-2">{Number(month.slice(5))}月見込み <strong className="tabular-nums">{yen(estimated)}</strong></span>
        <ChevronRight size={16} aria-hidden="true" className="text-stone-500" />
      </Link>
      {batch && <section className="space-y-2 bg-white px-3 py-2">
        <div className="flex items-center gap-1">
          <ChoiceChip selected={!filterId} onClick={() => setFilterId('')}>すべての勤務先</ChoiceChip>
          <div className="min-w-0">
            <WorkplacePills workplaces={activeWorkplaces} calendar={calendar.data} value={filterId} onSelect={(id) => {
              setFilterId(id)
              if (pattern?.workplaceId !== id) setPattern(undefined)
            }} />
          </div>
        </div>
        <ShiftPatternBar workplaces={patternWorkplaces} calendar={calendar.data} value={pattern?.id} onSelect={(item) => {
          setPattern(item)
          setMessage('')
        }} />
      </section>}
      <div className="grid grid-cols-7 border-b border-stone-200/90 bg-white text-center text-xs font-medium">
        {weekdays.map((label, index) => <div key={label} className={cn('py-2 text-stone-500', index === 0 && 'text-rose-700', index === 6 && 'text-sky-700')}>{label}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-px bg-stone-200/90 pb-px">
        {days.map((day, index) => {
          if (!day) return <div key={index} aria-hidden="true" className="min-h-[4.75rem] bg-stone-50 sm:min-h-28" />
          const daily = shiftsByDay.get(day) ?? []
          const paydays = paydaysByDay.get(day) ?? []
          const chosen = batch ? selected.get(day) : undefined
          const isToday = day === today
          const outside = !day.startsWith(month)
          const dayTone = index % 7 === 0 || isJapaneseHoliday(day) ? 'text-rose-700' :
            index % 7 === 6 ? 'text-sky-700' : 'text-zinc-900'
          return <button type="button" key={day} aria-label={`${dayLabel(day)}、シフト ${daily.length} 件、給料予定 ${paydays.length} 件`}
            aria-current={isToday ? 'date' : undefined} aria-pressed={batch ? Boolean(chosen) : undefined}
            disabled={batch && busy} onClick={() => tapDay(day)}
            className={cn('relative flex min-h-[4.75rem] min-w-0 flex-col gap-0.5 bg-white p-0.5 text-left hover:bg-stone-50 focus-visible:z-10 focus-visible:outline-offset-[-2px] sm:min-h-28 sm:p-1.5',
              outside && 'bg-stone-50', chosen && 'bg-teal-50')}>
            <span className="flex w-full items-center justify-between">
              <span className={cn('grid size-5 place-items-center rounded-full text-[11px] font-medium tabular-nums sm:size-6 sm:text-sm',
                outside ? 'text-stone-400' : dayTone, isToday && 'bg-stone-200 text-zinc-900')}>{Number(day.slice(-2))}</span>
            </span>
            {paydays.map(({ period }) => <span key={period.id} className="max-w-full truncate self-start px-1 text-[9px] font-semibold text-teal-800 sm:text-[10px]">
              <span className="sm:hidden">給</span>
              <span className="hidden sm:inline">給料日 {workplaceById.get(period.workplaceId)?.name}</span>
            </span>)}
            {daily.slice(0, 3).map((shift) => {
              const workplace = workplaceById.get(shift.workplaceId)
              return <ShiftStrip key={shift.id} shift={shift} name={workplace?.name ?? '勤務先'}
                hex={workplace ? resolveShiftColor(shift, workplace, calendar.data).displayHex : '#78716c'}
                provisional={provisional.has(shift.id)} />
            })}
            {daily.length > 3 && <span className="px-0.5 text-[9px] text-stone-600">+{daily.length - 3} 件</span>}
            {chosen && <span className="max-w-full truncate rounded-full bg-teal-100 px-0.5 text-[9px] font-medium text-teal-950 sm:text-xs">
              {compactTime(chosen.startMinute)}-{chosen.endDayOffset ? '翌' : ''}{compactTime(chosen.endMinute)}
            </span>}
          </button>
        })}
      </div>
    </>}
    {!pending && calendar.data?.status === 'needs_reconnect' && <Link to="/settings"
      className="flex min-h-11 items-center px-3 text-sm font-medium text-amber-800">Google カレンダーを再接続</Link>}
    <div className="px-3">
      <Feedback error={shifts.error ?? workplaces.error ?? periods.error ?? summaries.error ?? calendar.error} message={message} />
    </div>
    {batch && !pending && !confirming && <div className="fixed inset-x-0 bottom-[var(--tab-bar-height)] z-10 border-t border-stone-200 bg-white lg:bottom-0">
      <div className="mx-auto flex max-w-3xl items-center gap-2 px-3 py-2">
        <Button variant="ghost" disabled={busy || !selected.size} onClick={() => { setSelected(new Map()); setMessage('') }}>日付の選択を解除</Button>
        <Button variant="primary" className="flex-1" disabled={busy || !selected.size} onClick={startPreview}>{selected.size}日分のシフトを確認</Button>
      </div>
    </div>}
    {openDay && !confirming && <ShiftDaySheet key={openDay} day={openDay} shifts={shiftsByDay.get(openDay) ?? []}
      paydays={paydaysByDay.get(openDay) ?? []} workplaces={workplaces.data ?? []} calendar={calendar.data}
      onClose={() => setOpenDay(undefined)} onSaved={(text) => { setOpenDay(undefined); setMessage(text) }}
      onPeriod={(id) => {
        const item = periods.data?.find(({ period }) => period.id === id)
        if (!item) return
        flushSync(() => setOpenDay(undefined))
        void navigate({ to: '/payroll', search: { period: id, year: Number(item.period.expectedPayOn.slice(0, 4)),
          axis: 'expected_pay_month', view: 'monthly' } })
      }} />}
    {confirming && <ModalDialog title="まとめ入力" onClose={() => setConfirming(false)}>
      <div className="space-y-2">
        {preview.isPending ? <Skeleton className="h-32" /> : preview.data && <>
          <p className="text-sm font-semibold">登録できるシフト {preview.data.eligibleCount} 件</p>
          <ul className="max-h-60 divide-y divide-stone-200/80 overflow-auto text-sm">
            {preview.data.rows.map(({ shift, exact, partial }) => <li key={shift.workOn} className="flex flex-wrap justify-between gap-x-2 py-2">
              <span>{dayLabel(shift.workOn)} {workplaceById.get(shift.workplaceId)?.name}
                <span className="block text-xs text-stone-500">{time(shift.startMinute)}〜{shift.endDayOffset ? '翌 ' : ''}{time(shift.endMinute)}</span>
              </span>
              <span className={exact || partial ? 'text-amber-800' : 'text-stone-500'}>
                {exact ? '完全重複のため除外' : partial ? (allowPartial ? '時間が重なるシフトを登録' : '時間が重なるため除外') : '登録可能'}
              </span>
            </li>)}
          </ul>
        </>}
        <CheckField label="時間が重なるシフトも登録する" checked={allowPartial} disabled={busy || !preview.variables} onChange={(event) => {
          if (preview.variables) preview.mutate({ ...preview.variables, allowPartialOverlap: event.target.checked })
        }} />
        <Button variant="primary" className="w-full" disabled={busy || !preview.data?.eligibleCount} onClick={() => {
          if (!preview.variables) return
          create.mutate(preview.variables, { onSuccess: (items) => {
            setSelected(new Map())
            setConfirming(false)
            setMessage(items.length ? items.length + ' 件のシフトを登録しました。' : '登録できるシフトがありませんでした。')
          } })
        }}>シフトを登録</Button>
        <Feedback error={preview.error ?? create.error} />
      </div>
    </ModalDialog>}
  </div>
}
