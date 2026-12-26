import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { resolveWorkplaceColor, type PeriodSummary, type TimeAxis } from '@shiftwithme/domain'
import { useCalendarConnection } from '@/features/integrations/api/useIntegrations'
import { useShifts } from '@/features/shifts/api/useShifts'
import { useWorkplaces } from '@/features/workplaces/api/useWorkplaces'
import { axisLabels, date, todayOn, yen } from '@/shared/lib/format'
import { Badge } from '@/shared/ui/Badge'
import { Button } from '@/shared/ui/Button'
import { ColorDot } from '@/shared/ui/ColorSwatches'
import { Feedback } from '@/shared/ui/Feedback'
import { initialListLimit, MoreButton } from '@/shared/ui/MoreButton'
import { SegmentedControl } from '@/shared/ui/SegmentedControl'
import { Skeleton } from '@/shared/ui/Skeleton'
import { useAnnualTarget, useMonthSummaries, usePayPeriods, usePayReceipts, useReceiptCandidates } from '../api/usePayroll'
import { AnnualTarget } from '../components/AnnualTarget'
import { MonthlyPayrollChart } from '../components/MonthlyPayrollChart'
import { PeriodDetailDialog, ReceiptStatus } from '../components/PeriodDetailDialog'
import { ReceiptCandidates } from '../components/ReceiptCandidates'

const axes = [
  { value: 'work_month', label: axisLabels.work_month },
  { value: 'expected_pay_month', label: axisLabels.expected_pay_month },
  { value: 'paid_month', label: axisLabels.paid_month },
] as const
const views = [{ value: 'monthly', label: '月別' }, { value: 'yearly', label: '年間' }] as const

function PeriodList({ items, axis, onOpen, workplaceInfo }: {
  items: PeriodSummary[]
  axis: TimeAxis
  onOpen: (id: string) => void
  workplaceInfo: (id: string) => { name: string; color: string }
}) {
  const [expanded, setExpanded] = useState(false)
  const visible = expanded ? items : items.slice(0, initialListLimit)
  if (!items.length) return null

  return <section className="bg-white px-4 py-3">
    <h2 className="section-title">給与期間</h2>
    <ul className="divide-y divide-stone-200/80">
      {visible.map((item) => {
        const { name, color } = workplaceInfo(item.period.workplaceId)
        const amount = axis === 'paid_month' ? item.receivedYen : item.estimatedGrossYen
        return <li key={item.period.id}>
          <button type="button" className="flex min-h-16 w-full items-center gap-2 py-2 text-left font-medium hover:bg-stone-50"
            onClick={() => onOpen(item.period.id)}>
            <ColorDot hex={color} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="break-words">{name}</span>
                <ReceiptStatus period={item} />
                {!('error' in item.payroll) && item.payroll.isProvisional && <Badge tone="warning">暫定</Badge>}
              </span>
              <span className="block text-xs text-stone-600">{date(item.period.expectedPayOn)} 支給予定</span>
            </span>
            <span className="shrink-0 text-sm tabular-nums">{yen(amount)}</span>
            <ChevronRight size={16} className="shrink-0 text-stone-500" aria-hidden="true" />
          </button>
        </li>
      })}
    </ul>
    <MoreButton count={items.length} expanded={expanded} onToggle={() => setExpanded(!expanded)} />
  </section>
}

export function PayrollPage() {
  const { axis, year, view, period } = useSearch({ from: '/payroll' })
  const navigate = useNavigate({ from: '/payroll' })
  const setSearch = (patch: Partial<{ axis: TimeAxis; year: number; view: typeof view; period: string | undefined }>, replace = false) =>
    void navigate({ to: '/payroll', search: (previous) => ({ ...previous, ...patch }), replace, resetScroll: false })
  const workplaces = useWorkplaces()
  const calendar = useCalendarConnection()
  const periods = usePayPeriods()
  const receipts = usePayReceipts()
  const candidates = useReceiptCandidates()
  const yearKey = String(year).padStart(4, '0')
  const startsOn = yearKey + '-01-01'
  const endsBefore = String(year + 1).padStart(4, '0') + '-01-01'
  const shifts = useShifts({ startsOn, ...(year < 9999 ? { endsBefore } : {}) })
  const summaries = useMonthSummaries(axis, year)
  const annualTarget = useAnnualTarget(year, axis)
  const workplaceById = new Map(workplaces.data?.map((item) => [item.id, item]))
  const paidPeriods = new Set(receipts.data?.filter((item) => item.paidOn.startsWith(yearKey + '-')).map((item) => item.payPeriodId))
  const workPeriods = new Set(shifts.data?.filter((item) => item.status !== 'cancelled').map((item) => item.payPeriodId))
  const visiblePeriods = (periods.data ?? []).filter(({ period }) => axis === 'paid_month' ? paidPeriods.has(period.id) :
    axis === 'work_month' ? workPeriods.has(period.id) : period.expectedPayOn.startsWith(yearKey + '-'))
  const axisQuery = axis === 'paid_month' ? receipts : axis === 'work_month' ? shifts : periods
  const pending = [periods, axisQuery, summaries, workplaces, calendar, receipts, candidates, annualTarget].some((query) => query.isPending)
  const error = workplaces.error ?? calendar.error ?? periods.error ?? receipts.error ?? axisQuery.error ?? summaries.error ?? candidates.error
  const hasRows = Boolean(summaries.data?.length)
  const currentMonth = todayOn().slice(0, 7)
  const calendarMonth = currentMonth.startsWith(yearKey + '-') ? currentMonth : yearKey + '-01'

  return <div className="space-y-6">
    <header className="flex items-center justify-between gap-2">
      <h1 className="page-title">給与</h1>
      <div className="flex items-center">
        <Button variant="ghost" aria-label="前年を表示" onClick={() => setSearch({ year: year - 1 })} disabled={year <= 1}><ChevronLeft size={18} aria-hidden="true" /></Button>
        <span className="text-sm font-medium tabular-nums">{year}年</span>
        <Button variant="ghost" aria-label="翌年を表示" onClick={() => setSearch({ year: year + 1 })} disabled={year >= 9999}><ChevronRight size={18} aria-hidden="true" /></Button>
      </div>
    </header>
    <div className="flex flex-wrap gap-2">
      <SegmentedControl label="給与集計の時間軸" options={axes} value={axis} onChange={(axis) => setSearch({ axis })} />
      <SegmentedControl label="集計単位" options={views} value={view} onChange={(view) => setSearch({ view })} />
    </div>
    <Feedback error={error} />
    {pending ? <Skeleton className="h-[30rem]" /> : <>
      {hasRows ? <MonthlyPayrollChart key={year + axis + view} rows={summaries.data ?? []} year={year} axis={axis}
        annual={view === 'yearly'} workplaceById={workplaceById} calendar={calendar.data} /> :
        !error && !visiblePeriods.length && <section className="space-y-3 bg-white p-4">
          <p className="text-sm text-stone-600">この年の給与データはありません。</p>
          <Link to="/" search={{ month: calendarMonth }} className="inline-flex min-h-11 items-center rounded-lg bg-stone-100 px-3 text-sm font-medium">
            シフトを入力
          </Link>
        </section>}
      <PeriodList key={year + axis} items={visiblePeriods} axis={axis} onOpen={(period) => setSearch({ period })}
        workplaceInfo={(id) => {
          const workplace = workplaceById.get(id)
          return workplace ? { name: workplace.name, color: resolveWorkplaceColor(workplace, calendar.data).displayHex }
            : { name: '勤務先', color: '#78716c' }
        }} />
      <ReceiptCandidates candidates={candidates.data ?? []} periods={periods.data ?? []} receipts={receipts.data ?? []}
        workplaceById={workplaceById} />
      <AnnualTarget progress={annualTarget} axis={axis} />
    </>}
    {period && !pending && <PeriodDetailDialog key={period} id={period} workplaceById={workplaceById}
      onClose={() => setSearch({ period: undefined }, true)} />}
  </div>
}
