import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { resolveShiftColor, resolveWorkplaceColor, type CalendarConnection, type PeriodSummary, type Shift, type Workplace } from '@shiftwithme/domain'
import { dayLabel } from '@/shared/lib/format'
import { Badge } from '@/shared/ui/Badge'
import { ColorDot } from '@/shared/ui/ColorSwatches'
import { Button } from '@/shared/ui/Button'
import { ModalDialog } from '@/shared/ui/ModalDialog'
import { ShiftForm } from './ShiftForm'
import { shiftTime } from './ShiftPatternBar'

export function ShiftDaySheet({ day, shifts, paydays, workplaces, calendar, onClose, onSaved, onPeriod }: {
  day: string
  shifts: Shift[]
  paydays: PeriodSummary[]
  workplaces: Workplace[]
  calendar?: CalendarConnection
  onClose: () => void
  onSaved: (message: string) => void
  onPeriod: (id: string) => void
}) {
  const [editId, setEditId] = useState<string>()
  const editing = shifts.find((shift) => shift.id === editId)
  const workplaceById = new Map(workplaces.map((item) => [item.id, item]))

  return <ModalDialog title={dayLabel(day)} onClose={onClose}>
    <div className="space-y-4">
      {(shifts.length > 0 || paydays.length > 0) && <section>
        <div className="flex min-h-10 items-center justify-between gap-2">
          <h2 className="section-title">この日の予定</h2>
          {editing && <Button variant="ghost" onClick={() => setEditId(undefined)}>シフトを追加</Button>}
        </div>
        <ul className="divide-y divide-stone-200/80">
          {shifts.map((shift) => {
            const workplace = workplaceById.get(shift.workplaceId)
            const color = workplace && resolveShiftColor(shift, workplace, calendar)
            return <li key={shift.id}>
              <button type="button" aria-pressed={editId === shift.id} onClick={() => setEditId(shift.id)}
                className="flex min-h-14 w-full items-center gap-2.5 px-2 py-2 text-left font-medium hover:bg-stone-50 aria-pressed:bg-stone-100">
                <ColorDot hex={color?.displayHex ?? '#78716c'} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{workplace?.name ?? '勤務先'}</span>
                  <span className="flex flex-wrap gap-x-2 text-xs text-stone-600">
                    <span>{shiftTime(shift)}</span><span>休憩 {shift.breakMinutes}分</span>
                  </span>
                </span>
                {shift.status === 'cancelled' && <Badge tone="danger">取消</Badge>}
                <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-stone-500" />
              </button>
            </li>
          })}
          {paydays.map(({ period }) => {
            const workplace = workplaceById.get(period.workplaceId)
            return <li key={period.id}>
              <button type="button" onClick={(event) => {
                event.currentTarget.closest('dialog')?.close()
                onPeriod(period.id)
              }} className="flex min-h-11 w-full items-center gap-2 px-2 text-left text-sm font-medium hover:bg-stone-50">
                <ColorDot hex={workplace ? resolveWorkplaceColor(workplace, calendar).displayHex : '#78716c'} />
                <span className="text-teal-800">給料日</span>
                <span className="flex-1">{workplace?.name ?? '勤務先'}</span>
                <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-stone-500" />
              </button>
            </li>
          })}
        </ul>
      </section>}
      <ShiftForm key={editing?.id ?? 'new'} shift={editing} initialDate={day} workplaces={workplaces} calendar={calendar} onSaved={onSaved} />
    </div>
  </ModalDialog>
}
