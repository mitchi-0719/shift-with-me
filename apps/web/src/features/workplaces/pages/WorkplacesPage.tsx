import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { resolveWorkplaceColor } from '@shiftwithme/domain'
import { useCalendarConnection } from '@/features/integrations/api/useIntegrations'
import { Badge } from '@/shared/ui/Badge'
import { Button } from '@/shared/ui/Button'
import { ColorDot } from '@/shared/ui/ColorSwatches'
import { Feedback } from '@/shared/ui/Feedback'
import { Skeleton } from '@/shared/ui/Skeleton'
import { useWorkplaces } from '../api/useWorkplaces'
import { WorkplaceDialog, type WorkplaceSection } from '../components/WorkplaceDialog'

const closingDay = (day: number) => day === 31 ? '月末' : day + '日'
const offsets = ['締め月', '翌月', '翌々月']

export function WorkplacesPage() {
  const workplaces = useWorkplaces()
  const calendar = useCalendarConnection()
  const [editor, setEditor] = useState<{ id?: string; section: WorkplaceSection } | null>(null)
  const [message, setMessage] = useState('')
  const selected = workplaces.data?.find((item) => item.id === editor?.id)
  const pending = workplaces.isPending || calendar.isPending
  const empty = workplaces.data?.length === 0
  const addWorkplace = () => setEditor({ section: '基本情報' })

  return <div className="space-y-6">
    <header className="flex items-center justify-between gap-2">
      <h1 className="page-title">勤務先</h1>
      {!empty && <Button variant="primary" disabled={pending} onClick={addWorkplace}>勤務先を追加</Button>}
    </header>
    <Feedback error={workplaces.error ?? calendar.error} message={message} />
    {pending ? <Skeleton className="h-56" /> : empty ?
      <div className="space-y-3 bg-white p-4">
        <p className="text-sm text-stone-600">勤務先が登録されていません。</p>
        <Button variant="primary" onClick={addWorkplace}>勤務先を追加</Button>
      </div> :
      <ul className="divide-y divide-stone-200/80 bg-white">
        {workplaces.data?.map((workplace) => <li key={workplace.id}>
          <button type="button" className="flex min-h-[4.5rem] w-full items-center gap-3 px-4 py-2 text-left font-medium hover:bg-stone-50"
            onClick={() => setEditor({ id: workplace.id, section: '基本情報' })}>
            <ColorDot hex={resolveWorkplaceColor(workplace, calendar.data).displayHex} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2">
                <span className="break-words">{workplace.name}</span>
                {workplace.archivedAt && <Badge tone="neutral">アーカイブ</Badge>}
              </span>
              <span className="flex flex-wrap gap-x-3 text-sm text-stone-600">
                <span>{closingDay(workplace.cutoffDay)}締め</span>
                <span>{offsets[workplace.payMonthOffset]}{closingDay(workplace.payDay)}支給</span>
              </span>
            </span>
            <ChevronRight size={16} className="shrink-0 text-stone-500" aria-hidden="true" />
          </button>
        </li>)}
      </ul>}
    {editor && (!editor.id || selected) && <WorkplaceDialog key={editor.id ?? 'new'} workplace={selected} initialSection={editor.section}
      onClose={() => setEditor(null)} onSaved={(text, newId) => {
        setEditor(newId ? { id: newId, section: '給与単価' } : null)
        setMessage(text)
      }} />}
  </div>
}
