import { createFileRoute, type SearchSchemaInput } from '@tanstack/react-router'
import type { TimeAxis } from '@shiftwithme/domain'
import { PayrollPage } from '@/features/payroll/pages/PayrollPage'
import { todayOn } from '@/shared/lib/format'

export const Route = createFileRoute('/payroll')({
  validateSearch: (search: { year?: number | string; axis?: TimeAxis; view?: 'monthly' | 'yearly'; period?: string } & SearchSchemaInput): {
    year: number
    axis: TimeAxis
    view: 'monthly' | 'yearly'
    period?: string
  } => {
    const year = typeof search.year === 'number' || typeof search.year === 'string' ? String(search.year) : ''
    return {
      year: /^(?!0000)\d{4}$/.test(year) ? Number(year) : Number(todayOn().slice(0, 4)),
      axis: search.axis === 'work_month' || search.axis === 'paid_month' ? search.axis : 'expected_pay_month',
      view: search.view === 'yearly' ? 'yearly' : 'monthly',
      period: typeof search.period === 'string' && search.period.trim() ? search.period : undefined,
    }
  },
  component: PayrollPage,
})
