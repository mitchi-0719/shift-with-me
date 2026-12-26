import type { CreateWorkplaceInput, PayPolicyInput, UpdateWorkplaceInput, WageRateInput } from '@shiftwithme/domain'
import { useUserMutation, useUserQuery } from '@/features/auth/api/useAuth'
import { queryKeys } from '@/shared/api/query-keys'

export const useWorkplaces = () => useUserQuery(queryKeys.workplaces, (api) => api.listWorkplaces())
export const useWageRates = (id: string) => useUserQuery((user) => queryKeys.wageRates(user, id), (api) => api.listWageRates(id), Boolean(id))
export const usePayPolicies = (id: string) => useUserQuery((user) => queryKeys.payPolicies(user, id), (api) => api.listPayPolicies(id), Boolean(id))
export const useCreateWorkplace = () => useUserMutation((api, input: CreateWorkplaceInput) => api.createWorkplace(input))
export const useUpdateWorkplace = () => useUserMutation((api, { id, input }: { id: string; input: UpdateWorkplaceInput }) => api.updateWorkplace(id, input))
export const useArchiveWorkplace = () => useUserMutation((api, { id, revision, archived }: { id: string; revision: number; archived: boolean }) =>
  api.archiveWorkplace(id, revision, archived))
export const useCreateWageRate = () => useUserMutation((api, input: WageRateInput) => api.createWageRate(input))
export const useCreatePayPolicy = () => useUserMutation((api, input: PayPolicyInput) => api.createPayPolicy(input))
