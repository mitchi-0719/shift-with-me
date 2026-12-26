import { useState } from 'react'
import type { MuseReceiptCandidate, PayReceipt, PeriodSummary, Workplace } from '@shiftwithme/domain'
import { date, yen } from '@/shared/lib/format'
import { Button } from '@/shared/ui/Button'
import { InfoTip } from '@/shared/ui/InfoTip'
import { Feedback } from '@/shared/ui/Feedback'
import { SelectField } from '@/shared/ui/Fields'
import { useConfirmReceiptCandidate, useSkipReceiptCandidate } from '../api/usePayroll'

function Candidate({ candidate, periods, receipts, workplaceById, onResolved }: {
  candidate: MuseReceiptCandidate
  periods: PeriodSummary[]
  receipts: PayReceipt[]
  workplaceById: Map<string, Workplace>
  onResolved: (message: string) => void
}) {
  const suggested = periods.find(({ period }) => period.id === candidate.suggestedPayPeriodId)?.period.id
  const [selectedPeriod, setSelectedPeriod] = useState<string>()
  const [selectedReceipt, setSelectedReceipt] = useState('')
  const confirm = useConfirmReceiptCandidate()
  const skip = useSkipReceiptCandidate()
  const periodId = selectedPeriod ?? suggested ?? ''
  const matches = receipts.filter((item) => item.payPeriodId === periodId && item.source === 'manual' &&
    item.paidOn === candidate.paidOn && item.receivedYen === candidate.receivedYen && !item.externalTransactionId)
  const receipt = matches.find((item) => item.id === selectedReceipt)
  const busy = confirm.isPending || skip.isPending

  function resolve(link: boolean) {
    if (!periodId || (link && !receipt)) return
    void confirm.mutateAsync({ id: candidate.id, input: {
      payPeriodId: periodId, ...(link && receipt ? { receiptId: receipt.id, receiptRevision: receipt.revision } : {}),
    } }).then(() => onResolved(link ? '着金記録と照合しました。' : '着金を確認しました。'), () => {})
  }

  function skipCandidate() {
    void skip.mutateAsync(candidate.id).then(() => onResolved('候補を見送りました。'), () => {})
  }

  return <article className="space-y-3 py-3">
    <div className="flex flex-wrap items-center gap-2">
      <h3 className="font-medium">{candidate.payerLabel}</h3>
      <InfoTip label="候補に挙がった理由">{candidate.matchReason}</InfoTip>
    </div>
    <p className="flex flex-wrap gap-x-3 text-sm"><span>{date(candidate.paidOn)}</span><strong className="tabular-nums">{yen(candidate.receivedYen)}</strong></p>
    <div className="grid gap-3 lg:grid-cols-2">
      <SelectField label="対象の給与期間" value={periodId} disabled={busy} onChange={(event) => {
        setSelectedPeriod(event.target.value)
        setSelectedReceipt('')
      }}>
        <option value="">給与期間を選択</option>
        {periods.map(({ period }) => <option key={period.id} value={period.id}>
          {workplaceById.get(period.workplaceId)?.name ?? '勤務先'}の{date(period.expectedPayOn)}支給分
        </option>)}
      </SelectField>
      {matches.length > 0 && <SelectField label="照合する着金記録" value={receipt?.id ?? ''} disabled={busy}
        onChange={(event) => setSelectedReceipt(event.target.value)}>
        <option value="">着金記録を選択</option>
        {matches.map((item, index) => <option key={item.id} value={item.id}>
          {index + 1}. {date(item.paidOn)}の着金 {yen(item.receivedYen)} {item.payerLabel ?? ''} {item.note ?? ''}
        </option>)}
      </SelectField>}
    </div>
    <div className="flex flex-wrap gap-2">
      <Button disabled={!periodId || busy} onClick={() => resolve(false)}>新規着金を登録</Button>
      <Button disabled={!receipt || busy} onClick={() => resolve(true)}>着金記録と照合</Button>
      <Button variant="ghost" disabled={busy} onClick={skipCandidate}>候補を見送る</Button>
    </div>
    {matches.length > 0 && <InfoTip label="着金を照合する条件">日付と金額が同じ記録があります。同じ入金なら、その記録と照合できます。</InfoTip>}
    <Feedback error={confirm.error ?? skip.error} />
  </article>
}

export function ReceiptCandidates({ candidates, periods, receipts, workplaceById }: {
  candidates: MuseReceiptCandidate[]
  periods: PeriodSummary[]
  receipts: PayReceipt[]
  workplaceById: Map<string, Workplace>
}) {
  const pending = candidates.filter((item) => item.status === 'pending')
  const [message, setMessage] = useState('')
  if (!pending.length) return message ? <Feedback message={message} /> : null

  return <section className="bg-white px-4 py-3">
    <h2 className="section-title">着金候補</h2>
    <Feedback message={message} />
    <div className="divide-y divide-stone-200/80">
      {pending.map((item) => <Candidate key={item.id} candidate={item} periods={periods} receipts={receipts}
        workplaceById={workplaceById} onResolved={setMessage} />)}
    </div>
  </section>
}
