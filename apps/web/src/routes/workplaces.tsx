import { createFileRoute } from '@tanstack/react-router'
import { WorkplacesPage } from '@/features/workplaces/pages/WorkplacesPage'

export const Route = createFileRoute('/workplaces')({ component: WorkplacesPage })
