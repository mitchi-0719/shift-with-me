import { useState, type FormEvent } from 'react'
import type { TimeAxis } from '@shiftwithme/domain'
import { optionalNumber, yen } from '@/shared/lib/format'
import { Button } from '@/shared/ui/Button'
import { InfoTip } from '@/shared/ui/InfoTip'
import { Feedback } from '@/shared/ui/Feedback'
import { Field } from '@/shared/ui/Fields'
import { useSetAnnualTarget, type useAnnualTarget } from '../api/usePayroll'

function Progress({ label, value, max, remaining }: {
  label: string
  value: number | null
  max: number | null
  remaining: number | null
}) {
  return <div className="space-y-1">
    <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
      <span className="font-medium">{label}</span><strong className="tabular-nums">{yen(value)}</strong>
    </div>
    {max !== null && value !== null && <>
      <progress aria-label={label + 'の年間目標に対する進捗'} aria-valuetext={yen(max) + 'のうち' + yen(value)}
        max={max || 1} value={max === 0 && value > 0 ? 1 : Math.min(value, max)}
        className="block h-2 w-full overflow-hidden rounded-full bg-stone-100 accent-teal-700 [&::-webkit-progress-bar]:bg-stone-100 [&::-webkit-progress-value]:bg-teal-700" />
      <p className="text-xs text-stone-600">{value > max ? '上限を ' + yen(value - max) + ' 超過' : '上限まで ' + yen(remaining)}</p>
    </>}
  </div>
}

export function AnnualTarget({ progress, axis }: { progress: ReturnType<typeof useAnnualTarget>; axis: TimeAxis }) {
  const save = useSetAnnualTarget()
  const [editing, setEditing] = useState(false)
  const target = progress.data?.annualTargetYen ?? null

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    save.mutate(optionalNumber(new FormData(event.currentTarget), 'target') ?? null, { onSuccess: () => setEditing(false) })
  }

  return <section className="space-y-3 bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="section-title">年間の目標上限</h2>
      {!editing && <Button variant="primary" disabled={!progress.data} onClick={() => { save.reset(); setEditing(true) }}>{target === null ? '上限を設定' : '上限を変更'}</Button>}
    </div>
    {editing ? <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <Field label="上限額（円）" type="number" name="target" min="0" max={Number.MAX_SAFE_INTEGER}
        defaultValue={target ?? ''} disabled={save.isPending} />
      <Button type="submit" variant="primary" disabled={save.isPending}>上限を保存</Button>
      <Button disabled={save.isPending} onClick={() => { setEditing(false); save.reset() }}>上限の編集をやめる</Button>
      <InfoTip label="上限を解除する方法">空欄のまま保存すると上限を解除できます。</InfoTip>
    </form> : target !== null && <p className="text-sm text-stone-600">{yen(target)}</p>}
    {target !== null && progress.data && (axis === 'paid_month' ? <Progress label="確認済み着金" value={progress.data.receivedYen}
      max={target} remaining={progress.data.actualRemainingYen} /> : <>
      <Progress label="見込み総支給" value={progress.data.estimatedGrossYen} max={target} remaining={progress.data.remainingYen} />
      {axis === 'expected_pay_month' && <Progress label="明細総支給" value={progress.data.actualGrossYen}
        max={target} remaining={progress.data.actualRemainingYen} />}
    </>)}
    <Feedback error={progress.error ?? save.error} message={save.isSuccess ? '年間目標上限を更新しました。' : undefined} />
  </section>
}
