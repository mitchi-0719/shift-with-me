import { resolveWorkplaceColor, type CalendarConnection, type ShiftPattern, type ShiftTiming, type Workplace } from '@shiftwithme/domain'
import { time } from '@/shared/lib/format'
import { ColorDot } from '@/shared/ui/ColorSwatches'
import { Feedback } from '@/shared/ui/Feedback'
import { ChoiceChip } from '@/shared/ui/ChoiceChip'
import { Button } from '@/shared/ui/Button'
import { usePinShiftPattern, useShiftPatterns } from '../api/useShifts'

export function shiftTime(timing: ShiftTiming) {
  return time(timing.startMinute) + '〜' + (timing.endDayOffset ? '翌 ' : '') + time(timing.endMinute)
}

export function WorkplacePills({ workplaces, calendar, value, onSelect }: {
  workplaces: Workplace[]
  calendar?: CalendarConnection
  value: string
  onSelect: (id: string) => void
}) {
  return <div className="flex gap-2 overflow-x-auto p-0.5" role="group" aria-label="勤務先">
    {workplaces.map((workplace) => <ChoiceChip key={workplace.id} selected={value === workplace.id}
      onClick={() => onSelect(workplace.id)}>
      <ColorDot hex={resolveWorkplaceColor(workplace, calendar).displayHex} />{workplace.name}
    </ChoiceChip>)}
  </div>
}

export function ShiftPatternBar({ workplaces, calendar, value, onSelect }: {
  workplaces: Workplace[]
  calendar?: CalendarConnection
  value?: string
  onSelect: (pattern: ShiftPattern) => void
}) {
  const patterns = useShiftPatterns()
  const pin = usePinShiftPattern()
  const workplaceById = new Map(workplaces.map((item) => [item.id, item]))
  const available = (patterns.data ?? []).filter((item) => workplaceById.has(item.workplaceId))
  const visible = [...available.filter((item) => item.pinnedAt), ...available.filter((item) => !item.pinnedAt).slice(0, 8)]

  if (!visible.length && !patterns.error && !pin.error) return null
  const selected = visible.find((item) => item.id === value)

  return <div className="min-w-0 space-y-1">
    <div className="flex gap-2 overflow-x-auto p-0.5" role="group" aria-label="シフトパターン">
      {visible.map((item) => {
        const workplace = workplaceById.get(item.workplaceId)!
        return <ChoiceChip key={item.id} selected={value === item.id} className="text-left text-xs" onClick={() => onSelect(item)}>
          <ColorDot hex={resolveWorkplaceColor(workplace, calendar).displayHex} />
          <span><span className="block">{workplace.name}</span>{shiftTime(item)}</span>
        </ChoiceChip>
      })}
    </div>
    {visible.length > 0 && <Button variant="ghost" disabled={!selected || pin.isPending}
      onClick={() => selected && pin.mutate({ id: selected.id, pinned: !selected.pinnedAt })}>
      {selected?.pinnedAt ? 'パターンの固定を解除' : 'パターンを固定'}
    </Button>}
    <Feedback error={patterns.error ?? pin.error} />
  </div>
}
