import { createFileRoute } from '@tanstack/react-router'
import { SettingsPage } from '@/features/integrations/pages/SettingsPage'

export const Route = createFileRoute('/settings')({ component: SettingsPage })
