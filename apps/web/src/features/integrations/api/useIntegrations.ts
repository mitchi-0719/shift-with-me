import type { CalendarConnection } from '@shiftwithme/domain'
import { useQueryClient } from '@tanstack/react-query'
import type { ShiftWithMeApiClient } from '@/shared/api/client'
import { useCurrentUser, useUserMutation, useUserQuery } from '@/features/auth/api/useAuth'
import { queryKeys } from '@/shared/api/query-keys'

export const useCalendarConnection = () => useUserQuery(queryKeys.calendarConnection, (api) => api.getCalendarConnection())
export const useSetCalendarConnected = () => useUserMutation((api, connected: boolean) => api.setCalendarConnected(connected))
export const useRetryCalendarSync = () => useUserMutation((api) => api.retryCalendarSync())
export const useMcpConnections = () => useUserQuery(queryKeys.mcpConnections, (api) => api.listMcpConnections())
export const useDisableMcpConnection = () => useUserMutation((api, id: string) => api.disableMcpConnection(id))
export const useExportData = () => useUserMutation((api, format: 'json' | 'csv') => api.exportData(format), false)

function useCalendarWrite<V>(write: (api: ShiftWithMeApiClient, value: V) => Promise<CalendarConnection>) {
  const client = useQueryClient()
  const userId = useCurrentUser().data?.id ?? ''
  return useUserMutation(write, false, (calendar) => {
    const queryKey = queryKeys.calendarConnection(userId)
    client.setQueryData(queryKey, calendar)
    return client.invalidateQueries({ queryKey })
  })
}

export const useSelectCalendar = () => useCalendarWrite((api, id: string) => api.selectCalendar(id))
export const useCreateGoogleCalendar = () => useCalendarWrite((api, input: { summary: string; backgroundColor: string }) =>
  api.createGoogleCalendar(input))
