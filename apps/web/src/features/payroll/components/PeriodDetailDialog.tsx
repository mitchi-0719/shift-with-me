import { useState, type FormEvent } from 'react'
import type { PayReceipt, PeriodSummary, Workplace } from '@shiftwithme/domain'
import { date, todayOn, optionalNumber, yen } from '@/shared/lib/format'
import { Badge } from '@/shared/ui/Badge'
import { Button } from '@/shared/ui/Button'
import { Feedback } from '@/shared/ui/Feedback'
import { Field } from '@/shared/ui/Fields'
import { InfoTip } from '@/shared/ui/InfoTip'
import { SegmentedControl } from '@/shared/ui/SegmentedControl'
import { Skeleton } from '@/shared/ui/Skeleton'
import { ModalDialog } from '@/shared/ui/ModalDialog'
import { useDeleteReceipt, usePayPeriod, usePayReceipts, useRegisterPayslip, useRegisterReceipt, useUpdateReceipt } from '../api/usePayroll'

const difference = (left: number | null, right: number | null) => left === null || right === null ? '—' :
  (left - right > 0 ? '+' : '') + yen(left - right)

export function ReceiptStatus({ period }: { period: PeriodSummary }) {
  return period.receiptStatus !== 'confirmed' && period.period.expectedPayOn <= todayOn()
    ? <Badge tone="warning">未確認</Badge> : null
}

function PayslipForm({ summary }: { summary: PeriodSummary }) {
  const save = useRegisterPayslip()
  const [validation, setValidation] = useState('')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const actualGrossYen = optionalNumber(form, 'gross')
    const payslipNetYen = optionalNumber(form, 'net')
    if (actualGrossYen === undefined && payslipNetYen === undefined) return setValidation('総支給額または手取り額を入力してください。')
    setValidation('')
    save.mutate({ id: summary.period.id, input: { revision: summary.period.revision, actualGrossYen, payslipNetYen } })
  }
  return <section className="space-y-3">
    <InfoTip label="見込み額と明細の差を表示">
    <dl className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 text-sm">
      <dt>現在の見込み総支給</dt><dd className="text-right">{yen(summary.estimatedGrossYen)}</dd>
      <dt>明細登録時の見込み{summary.period.snapshotTakenAt ? '（' + date(summary.period.snapshotTakenAt.slice(0, 10)) + '）' : ''}</dt>
      <dd className="text-right">{yen(summary.snapshotEstimatedGrossYen)}</dd>
      <dt>明細総支給 − 現在の見込み</dt><dd className="text-right">{difference(summary.actualGrossYen, summary.estimatedGrossYen)}</dd>
      <dt>明細総支給 − 登録時の見込み</dt><dd className="text-right">{difference(summary.actualGrossYen, summary.snapshotEstimatedGrossYen)}</dd>
      <dt>明細手取り − 確認済み着金</dt><dd className="text-right">{difference(summary.payslipNetYen, summary.receivedYen)}</dd>
    </dl>
    </InfoTip>
    <form className="space-y-3" onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="明細総支給（円）" name="gross" type="number" min="0" defaultValue={summary.actualGrossYen ?? ''} />
        <Field label="明細手取り（円）" name="net" type="number" min="0" defaultValue={summary.payslipNetYen ?? ''} />
      </div>
      <Button type="submit" variant="primary" disabled={save.isPending}>明細を保存</Button>
      <Feedback error={save.error} message={validation || (save.isSuccess ? '給与明細と見込みのスナップショットを保存しました。' : undefined)} />
    </form>
  </section>
}

function ReceiptForm({ summary, receipt, onSaved }: {
  summary: PeriodSummary
  receipt?: PayReceipt
  onSaved: () => void
}) {
  const create = useRegisterReceipt()
  const update = useUpdateReceipt()
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const input = {
      payPeriodId: summary.period.id, paidOn: String(form.get('paidOn')),
      receivedYen: Number(form.get('amount')), payerLabel: String(form.get('payer')), note: String(form.get('note')),
    }
    if (receipt) update.mutate({ id: receipt.id, revision: receipt.revision, input }, { onSuccess: onSaved })
    else create.mutate(input, { onSuccess: () => { formElement.reset(); onSaved() } })
  }
  return <form onSubmit={submit} className="space-y-3">
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="着金日" name="paidOn" type="date" defaultValue={receipt?.paidOn ?? todayOn()} required />
      <Field label="着金額（円）" name="amount" type="number" min="0" defaultValue={receipt?.receivedYen} required />
      <Field label="振込元（任意）" name="payer" defaultValue={receipt?.payerLabel} />
      <Field label="メモ（任意）" name="note" defaultValue={receipt?.note} />
    </div>
    <Button type="submit" variant="primary" disabled={create.isPending || update.isPending}>{receipt ? '着金を更新' : '着金を追加'}</Button>
    <Feedback error={create.error ?? update.error} />
  </form>
}

function Receipts({ summary }: { summary: PeriodSummary }) {
  const receipts = usePayReceipts(summary.period.id)
  const remove = useDeleteReceipt()
  const [editing, setEditing] = useState<PayReceipt>()
  const [confirm, setConfirm] = useState<string>()
  const [message, setMessage] = useState('')
  return <section className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="section-title">確認済み着金</h2>
      {(receipts.data?.length ?? 0) > 1 && <strong>{yen(summary.receivedYen)}</strong>}</div>
    {receipts.data?.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-stone-50 p-2 text-sm">
      <div><p className="flex flex-wrap gap-x-2 font-medium"><span>{date(item.paidOn)}</span><span>{yen(item.receivedYen)}</span></p>
        {item.payerLabel && <p>{item.payerLabel}</p>}
        {item.note && <p className="text-stone-600">{item.note}</p>}
      </div>
      <div className="flex flex-wrap gap-1">
        {!item.externalTransactionId && <Button variant="ghost" onClick={() => setEditing(item)}>着金を編集</Button>}
        <Button variant="danger" disabled={remove.isPending} onClick={() => {
          if (confirm !== item.id) return setConfirm(item.id)
          remove.mutate(item, { onSuccess: () => {
            setConfirm(undefined)
            setEditing(undefined)
            setMessage('着金記録を削除しました。')
          } })
        }}>{confirm === item.id ? '着金の削除を確定' : '着金を削除'}</Button>
        {confirm === item.id && <Button onClick={() => setConfirm(undefined)}>着金の削除をやめる</Button>}
      </div>
    </div>)}
    <ReceiptForm key={editing?.id ?? 'new'} summary={summary} receipt={editing} onSaved={() => {
      setMessage(editing ? '着金記録を更新しました。' : '着金記録を追加しました。')
      setEditing(undefined)
    }} />
    {editing && <Button onClick={() => setEditing(undefined)}>着金の編集をやめる</Button>}
    <Feedback error={receipts.error ?? remove.error} message={message} />
  </section>
}

export function PeriodDetailDialog({ id, workplaceById, onClose }: {
  id: string
  workplaceById: Map<string, Workplace>
  onClose: () => void
}) {
  const query = usePayPeriod(id)
  const receipts = usePayReceipts(id)
  const [section, setSection] = useState<'payslip' | 'receipts'>('payslip')
  const summary = query.data
  const pending = query.isPending || receipts.isPending
  return <ModalDialog title={summary ? (workplaceById.get(summary.period.workplaceId)?.name ?? '勤務先') + 'の給与期間' : '給与期間の詳細'}
    onClose={onClose}>
    <div className="space-y-4">
      <Feedback error={query.error} />
      {pending ? <Skeleton className="h-64" /> : summary && <>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{date(summary.period.expectedPayOn)} 支給予定</span><ReceiptStatus period={summary} />
          {!('error' in summary.payroll) && summary.payroll.isProvisional && <Badge tone="warning">暫定</Badge>}
        </div>
        <p className="text-sm text-stone-600">{date(summary.period.startsOn)} から {date(summary.period.endsBefore)} の前日まで</p>
        {'error' in summary.payroll ? <p className="text-sm text-amber-900">給与単価が未登録のシフトがあります。</p> :
          <details className="rounded-lg bg-stone-50 px-3">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">見込み総支給の計算内訳</summary>
            <ul className="max-h-44 space-y-1 overflow-auto pb-3 text-sm">
              {summary.payroll.lineItems.map((item) => <li key={item.id} className="flex flex-wrap justify-between gap-2">
                <span>{item.label.replaceAll('\u30fb', 'または')}{item.isProvisional && '（暫定計算）'}</span><strong>{yen(item.amountYen)}</strong>
              </li>)}
            </ul>
          </details>}
        <SegmentedControl label="給与期間の設定項目" value={section} onChange={setSection}
          options={[{ value: 'payslip', label: '給与明細' }, { value: 'receipts', label: '着金記録' }]} />
        {section === 'payslip' ? <PayslipForm summary={summary} /> : <Receipts summary={summary} />}
      </>}
    </div>
  </ModalDialog>
}
