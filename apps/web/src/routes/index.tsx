import { createFileRoute, type SearchSchemaInput } from '@tanstack/react-router'
import { CalendarHomePage } from '@/features/shifts/pages/CalendarHomePage'
import { todayOn } from '@/shared/lib/format'

export const Route = createFileRoute('/')({
  validateSearch: (search: { month?: string } & SearchSchemaInput) => ({
    month: typeof search.month === 'string' && /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(search.month)
      ? search.month : todayOn().slice(0, 7),
  }),
  component: CalendarHomePage,
})
