import { useState } from 'react'
import { resolveWorkplaceColor, type CalendarConnection, type MonthAxisSummary, type TimeAxis, type Workplace } from '@shiftwithme/domain'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { monthLabel, yen } from '@/shared/lib/format'
import { ColorDot } from '@/shared/ui/ColorSwatches'
import { initialListLimit, MoreButton } from '@/shared/ui/MoreButton'
import { SelectField } from '@/shared/ui/Fields'

const fields = {
  estimatedGrossYen: '見込み総支給',
  actualGrossYen: '明細総支給',
  payslipNetYen: '明細手取り',
  receivedYen: '確認済み着金',
} as const
type Metric = keyof typeof fields

const chartMargin = { top: 8, right: 12, bottom: 0, left: 0 }

function SquareDot({ cx, cy, stroke, size = 5 }: { cx?: number; cy?: number; stroke?: string; size?: number }) {
  if (cx == null || cy == null || !Number.isFinite(cx) || !Number.isFinite(cy)) return null
  return <rect x={cx - size / 2} y={cy - size / 2} width={size} height={size} fill={stroke} />
}

function yearlyRows(rows: MonthAxisSummary[], year: number) {
  const totals = new Map<string, MonthAxisSummary>()
  for (const row of rows) {
    const total = totals.get(row.workplaceId)
    if (!total) {
      totals.set(row.workplaceId, { ...row, month: String(year) })
      continue
    }
    for (const key of Object.keys(fields) as Metric[]) {
      const amount = row[key]
      if (key === 'estimatedGrossYen') total[key] = total[key] === null || amount === null ? null : total[key] + amount
      else if (amount !== null) total[key] = (total[key] ?? 0) + amount
    }
  }
  return [...totals.values()]
}

export function MonthlyPayrollChart({ rows, workplaceById, year, axis, annual, calendar }: {
  rows: MonthAxisSummary[]
  workplaceById: Map<string, Workplace>
  year: number
  axis: TimeAxis
  annual: boolean
  calendar?: CalendarConnection
}) {
  const [expanded, setExpanded] = useState(false)
  const [expectedMetric, setExpectedMetric] = useState<Metric>('estimatedGrossYen')
  const metric = axis === 'paid_month' ? 'receivedYen' : axis === 'work_month' ? 'estimatedGrossYen' : expectedMetric
  const metrics = axis === 'expected_pay_month' ? ['estimatedGrossYen', 'actualGrossYen', 'payslipNetYen'] as const : [metric]
  const entries = annual ? yearlyRows(rows, year) : rows
  const chartWorkplaces = [...new Set(entries.map((row) => row.workplaceId))].map((id, index) => {
    const workplace = workplaceById.get(id)
    return { id, key: 'workplace' + index, name: workplace?.name ?? '勤務先',
      color: workplace ? resolveWorkplaceColor(workplace, calendar).displayHex : '#78716c' }
  })
  const workplaceKey = new Map(chartWorkplaces.map((item) => [item.id, item.key]))
  const chartRows: { label: string; [key: string]: string | number | null }[] = annual ? [{ label: year + '年' }] :
    Array.from({ length: 12 }, (_, index) => ({ label: (index + 1) + '月' }))
  for (const row of entries) {
    const target = chartRows[annual ? 0 : Number(row.month.slice(5)) - 1]
    const key = workplaceKey.get(row.workplaceId)
    if (target && key) target[key] = row[metric]
  }
  const visibleEntries = expanded ? entries : entries.slice(0, initialListLimit)
  const chartElements = <>
    <CartesianGrid stroke="#e7e5e4" vertical={false} />
    <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#57534e' }} />
    <YAxis width={54} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#57534e' }}
      tickFormatter={(value: number) => value.toLocaleString('ja-JP')} />
    <Tooltip contentStyle={{ backgroundColor: '#fff', borderColor: '#e7e5e4', borderRadius: 8 }}
      formatter={(value) => typeof value === 'number' ? yen(value) : value} />
  </>
  return <section className="space-y-4 bg-white p-4">
    {axis === 'expected_pay_month' && <SelectField label="グラフの金額" value={metric}
      onChange={(event) => setExpectedMetric(event.target.value as Metric)}>
      {metrics.map((key) => <option key={key} value={key}>{fields[key]}</option>)}
    </SelectField>}
    <div aria-hidden="true">
      <ul className="mb-2 flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium text-stone-700">
        {chartWorkplaces.map((item) => <li key={item.id} className="flex items-center gap-1.5">
          <ColorDot hex={item.color} />{item.name}
        </li>)}
      </ul>
      <div className="h-56 min-w-0 sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          {annual ? <BarChart data={chartRows} accessibilityLayer={false} margin={chartMargin}>
            {chartElements}
            {chartWorkplaces.map((item) => <Bar key={item.id} dataKey={item.key} name={item.name} fill={item.color}
              radius={0} maxBarSize={48} isAnimationActive={false} />)}
          </BarChart> : <LineChart data={chartRows} accessibilityLayer={false} margin={chartMargin}>
            {chartElements}
            {chartWorkplaces.map((item) => <Line key={item.id} dataKey={item.key} name={item.name} stroke={item.color}
              type="linear" connectNulls={false} strokeWidth={2} dot={<SquareDot />} activeDot={<SquareDot size={8} />}
              isAnimationActive={false} />)}
          </LineChart>}
        </ResponsiveContainer>
      </div>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{annual ? '年間集計' : '月別集計'}の勤務先別内訳</caption>
        <thead className="bg-stone-50"><tr>
          <th scope="col" className="p-2 whitespace-nowrap">{annual ? '年' : '月'}</th>
          <th scope="col" className="p-2 whitespace-nowrap">勤務先</th>
          {metrics.map((key) => <th key={key} scope="col" className="p-2 text-right whitespace-nowrap">{fields[key]}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-stone-200/80">
          {visibleEntries.map((row) => <tr key={row.month + row.workplaceId}>
            <td className="p-2 whitespace-nowrap">{annual ? year + '年' : monthLabel(row.month)}</td>
            <th scope="row" className="p-2 font-medium whitespace-nowrap">{workplaceById.get(row.workplaceId)?.name ?? '勤務先'}</th>
            {metrics.map((key) => <td key={key} className="p-2 text-right tabular-nums">{yen(row[key])}</td>)}
          </tr>)}
        </tbody>
      </table>
    </div>
    <MoreButton count={entries.length} expanded={expanded} onToggle={() => setExpanded(!expanded)} />
  </section>
}
