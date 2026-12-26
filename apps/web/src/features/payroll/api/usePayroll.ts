import type { RegisterPayslipInput, RegisterReceiptInput, TimeAxis } from '@shiftwithme/domain'
import { useUserMutation, useUserQuery } from '@/features/auth/api/useAuth'
import type { ReceiptMatchInput } from '@/shared/api/client'
import { queryKeys } from '@/shared/api/query-keys'

export const usePayPeriods = (id?: string) => useUserQuery((user) => queryKeys.payPeriodList(user, id), (api) => api.listPayPeriods(id))
export const usePayPeriod = (id: string) => useUserQuery((user) => queryKeys.payPeriod(user, id), (api) => api.getPayPeriod(id))
export const usePayReceipts = (id?: string) => useUserQuery((user) => queryKeys.payReceipts(user, id), (api) => api.listPayReceipts(id))
export const useMonthSummaries = (axis: TimeAxis, year: number) =>
  useUserQuery((user) => queryKeys.monthSummaries(user, axis, year), (api) => api.getMonthSummaries(axis, year))
export const useAnnualTarget = (year: number, axis: TimeAxis) =>
  useUserQuery((user) => queryKeys.annualTarget(user, year, axis), (api) => api.getAnnualTargetProgress(year, axis))
export const useSetAnnualTarget = () => useUserMutation((api, value: number | null) => api.setAnnualTarget(value))
export const useRegisterPayslip = () => useUserMutation((api, { id, input }: { id: string; input: RegisterPayslipInput }) => api.registerPayslip(id, input))
export const useRegisterReceipt = () => useUserMutation((api, input: RegisterReceiptInput) => api.registerReceipt(input))
export const useUpdateReceipt = () => useUserMutation((api, { id, revision, input }: { id: string; revision: number; input: RegisterReceiptInput }) =>
  api.updateReceipt(id, revision, input))
export const useDeleteReceipt = () => useUserMutation((api, { id, revision }: { id: string; revision: number }) => api.deleteReceipt(id, revision))
export const useReceiptCandidates = () => useUserQuery(queryKeys.receiptCandidates, (api) => api.listReceiptCandidates())
export const useConfirmReceiptCandidate = () => useUserMutation((api, { id, input }: { id: string; input: ReceiptMatchInput }) => api.confirmReceiptCandidate(id, input))
export const useSkipReceiptCandidate = () => useUserMutation((api, id: string) => api.skipReceiptCandidate(id))
