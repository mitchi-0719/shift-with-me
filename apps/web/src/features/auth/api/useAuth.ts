import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { getApiClient, type ShiftWithMeApiClient } from '@/shared/api/client'
import { queryKeys } from '@/shared/api/query-keys'

const sessionMutationKey = [...queryKeys.session, 'change'] as const

export function useCurrentUser() {
  return useQuery({ queryKey: queryKeys.session, queryFn: () => getApiClient().getCurrentUser() })
}

export function useResetDemoData() {
  const client = useQueryClient()
  return useMutation({
    mutationKey: sessionMutationKey,
    mutationFn: () => getApiClient().resetDemoData(),
    onSuccess: () => client.invalidateQueries({ queryKey: ['shift-with-me'] }),
  })
}

export function useUserQuery<T>(
  key: (userId: string) => QueryKey, read: (api: ShiftWithMeApiClient) => Promise<T>, enabled = true,
) {
  const userId = useCurrentUser().data?.id ?? ''
  return useQuery({ queryKey: key(userId), queryFn: () => read(getApiClient()), enabled: Boolean(userId) && enabled })
}

export function useUserMutation<T, V>(
  write: (api: ShiftWithMeApiClient, value: V) => Promise<T>, refresh = true,
  onSuccess?: (value: T) => Promise<void>,
) {
  const client = useQueryClient()
  const userId = useCurrentUser().data?.id
  return useMutation({
    mutationFn: async (value: V) => {
      const api = getApiClient()
      if (!userId || (await api.getCurrentUser()).id !== userId) throw new Error('アカウントを確認できませんでした。')
      return write(api, value)
    },
    onSuccess: onSuccess ?? (() => userId && refresh ? client.invalidateQueries({ queryKey: queryKeys.user(userId) }) : undefined),
  })
}
