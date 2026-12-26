import type { BulkCreateShiftsInput, CreateShiftInput, CreateShiftSeriesInput, SeriesChangeInput, UpdateShiftInput } from '@shiftwithme/domain'
import { useUserMutation, useUserQuery } from '@/features/auth/api/useAuth'
import type { ShiftFilters } from '@/shared/api/client'
import { queryKeys } from '@/shared/api/query-keys'

export const useShifts = (filters: ShiftFilters = {}) => useUserQuery((user) => queryKeys.shiftList(user, filters), (api) => api.listShifts(filters))
export const useShiftPatterns = (id?: string) => useUserQuery((user) => queryKeys.shiftPatterns(user, id), (api) => api.listShiftPatterns(id))
export const useShiftSeries = (id?: string) => useUserQuery((user) => queryKeys.shiftSeries(user, id), (api) => api.listShiftSeries(id))

interface Revision { id: string; revision: number }
interface ShiftWrite<T> { input: T; allowPartial: boolean }
interface SeriesWrite { id: string; input: SeriesChangeInput }

export const useCreateShift = () => useUserMutation((api, { input, allowPartial }: ShiftWrite<CreateShiftInput>) => api.createShift(input, allowPartial))
export const useUpdateShift = () => useUserMutation((api, { id, input, allowPartial }: ShiftWrite<UpdateShiftInput> & { id: string }) =>
  api.updateShift(id, input, allowPartial))
export const useCancelShift = () => useUserMutation((api, { id, revision }: Revision) => api.cancelShift(id, revision))
export const useDeleteShift = () => useUserMutation((api, { id, revision }: Revision) => api.deleteShift(id, revision))
export const usePinShiftPattern = () => useUserMutation((api, { id, pinned }: { id: string; pinned: boolean }) => api.pinShiftPattern(id, pinned))
export const useDeleteShiftPattern = () => useUserMutation((api, id: string) => api.deleteShiftPattern(id))
export const usePreviewBulk = () => useUserMutation((api, input: BulkCreateShiftsInput) => api.previewBulkCreateShifts(input), false)
export const useCreateBulk = () => useUserMutation((api, input: BulkCreateShiftsInput) => api.bulkCreateShifts(input))
export const useCreateSeries = () => useUserMutation((api, { input, allowPartial }: ShiftWrite<CreateShiftSeriesInput>) => api.createShiftSeries(input, allowPartial))
export const usePreviewSeries = () => useUserMutation((api, { id, input }: SeriesWrite) => api.previewSeriesChange(id, input), false)
export const useApplySeries = () => useUserMutation((api, { id, input, revisions, allowPartial }: SeriesWrite & {
  revisions: Readonly<Record<string, number>>
  allowPartial: boolean
}) => api.applySeriesChange(id, input, revisions, allowPartial))
