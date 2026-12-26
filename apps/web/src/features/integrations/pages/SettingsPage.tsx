import { useIsMutating } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useCurrentUser, useResetDemoData } from '@/features/auth/api/useAuth'
import { mcpScopeLabel } from '@/shared/lib/format'
import { Badge } from '@/shared/ui/Badge'
import { ExternalAiLogo, GoogleCalendarLogo } from '@/shared/ui/BrandLogos'
import { Button } from '@/shared/ui/Button'
import { AppColorPicker, ColorDot } from '@/shared/ui/ColorSwatches'
import { Feedback } from '@/shared/ui/Feedback'
import { Field } from '@/shared/ui/Fields'
import { InfoTip } from '@/shared/ui/InfoTip'
import { ModalDialog } from '@/shared/ui/ModalDialog'
import { Skeleton } from '@/shared/ui/Skeleton'
import {
  useCalendarConnection, useCreateGoogleCalendar, useDisableMcpConnection, useExportData, useMcpConnections,
  useRetryCalendarSync, useSelectCalendar, useSetCalendarConnected,
} from '../api/useIntegrations'

function CalendarSettings({ calendar, busy, adding, setAdding }: {
  calendar: ReturnType<typeof useCalendarConnection>
  busy: boolean
  adding: boolean
  setAdding: (value: boolean) => void
}) {
  const connect = useSetCalendarConnected()
  const sync = useRetryCalendarSync()
  const select = useSelectCalendar()
  const create = useCreateGoogleCalendar()
  const [color, setColor] = useState('#0f766e')
  const connection = calendar.data
  const connected = connection?.status === 'connected'

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const summary = String(new FormData(event.currentTarget).get('summary')).trim()
    if (summary) create.mutate({ summary, backgroundColor: color }, { onSuccess: () => setAdding(false) })
  }

  return <section className="space-y-3 px-4 py-4">
    <div className="flex flex-wrap items-center gap-2">
      <GoogleCalendarLogo />
      <h2 className="section-title">Google カレンダー</h2>
      {connection?.status === 'needs_reconnect' && <Badge tone="warning">再接続が必要</Badge>}
      <InfoTip label="Google カレンダーと共有するデータ">シフトの日時を同期します。給与やメモは共有しません。</InfoTip>
    </div>
    {connection && <>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant={connected ? 'secondary' : 'primary'} disabled={busy} onClick={() => { setAdding(false); connect.mutate(!connected) }}>
          {connected ? '接続を解除' : 'Google カレンダーに接続'}
        </Button>
        {connected && <Button variant="ghost" disabled={busy} onClick={() => sync.mutate()}>予定を再同期</Button>}
        {connected && connection.unsyncedCount > 0 && <span className="text-sm text-stone-600">未同期 {connection.unsyncedCount} 件</span>}
      </div>
      {connected && <>
        <fieldset className="divide-y divide-stone-200/80" disabled={busy}>
          <legend className="text-sm font-medium">接続先カレンダー</legend>
          {connection.availableCalendars.map((item) => <label key={item.id}
            className="flex min-h-12 cursor-pointer items-center gap-2 px-2 text-sm font-medium has-checked:bg-stone-100">
            <ColorDot hex={item.backgroundColor} />
            <span className="min-w-0 flex-1 break-words">{item.summary}</span>
            <input type="radio" name="calendar" checked={item.id === connection.selectedCalendarId}
              onChange={() => select.mutate(item.id)} className="w-4 shrink-0 accent-teal-700" />
          </label>)}
        </fieldset>
        <Button variant="ghost" aria-expanded={adding} disabled={busy} onClick={() => setAdding(!adding)}>
          {adding ? 'カレンダーの作成をやめる' : '専用カレンダーを追加'}
        </Button>
        {adding && <form className="space-y-2" onSubmit={submit}>
          <fieldset disabled={busy} className="space-y-2">
            <Field label="カレンダー名" name="summary" defaultValue="シフト" required />
            <AppColorPicker value={color} onChange={setColor} />
            <Button type="submit" variant="primary">カレンダーを作成して接続</Button>
          </fieldset>
        </form>}
      </>}
    </>}
    {connection?.lastErrorCode && <p role="status" className="text-sm text-amber-800">同期できませんでした。接続状態を確認してください。</p>}
    <Feedback error={calendar.error ?? connect.error ?? sync.error ?? select.error ?? create.error} />
  </section>
}

export function SettingsPage() {
  const user = useCurrentUser()
  const calendar = useCalendarConnection()
  const connections = useMcpConnections()
  const disable = useDisableMcpConnection()
  const dataExport = useExportData()
  const reset = useResetDemoData()
  const busy = useIsMutating() > 0
  const [adding, setAdding] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [message, setMessage] = useState('')
  const pending = calendar.isPending || connections.isPending
  const calendarPrimary = Boolean(calendar.data && (calendar.data.status !== 'connected' || adding))

  function download(format: 'json' | 'csv') {
    dataExport.mutate(format, { onSuccess: ({ content, contentType, filename }) => {
      const href = URL.createObjectURL(new Blob([content], { type: contentType }))
      const anchor = document.createElement('a')
      anchor.href = href
      anchor.download = filename
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(href), 1000)
      setMessage(filename + ' を保存しました。')
    } })
  }

  return <div className="space-y-6">
    <h1 className="page-title">設定</h1>
    {pending ? <Skeleton className="h-[34rem]" /> : <div className="divide-y divide-stone-200/80 bg-white">
      <section className="space-y-1 px-4 py-4">
        <h2 className="section-title">アカウント</h2>
        <p className="flex flex-wrap gap-x-3 break-words text-sm"><strong>{user.data?.name}</strong>
          <span className="text-stone-600">{user.data?.email}</span></p>
      </section>
      <CalendarSettings calendar={calendar} busy={busy} adding={adding} setAdding={setAdding} />
      <section className="space-y-2 px-4 py-4">
        <h2 className="section-title flex items-center gap-2"><ExternalAiLogo />外部 AI 連携</h2>
        <ul className="divide-y divide-stone-200/80">
          {connections.data?.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2"><strong className="text-sm">{item.clientName}</strong>
                {item.disabledAt && <Badge tone="neutral">無効</Badge>}</div>
              <ul aria-label="許可した操作" className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-stone-600">
                {item.scopes.map((scope) => <li key={scope}>{mcpScopeLabel(scope)}</li>)}
              </ul>
            </div>
            {!item.disabledAt && <Button variant="ghost" className="text-rose-800" disabled={busy} onClick={() => disable.mutate(item.id,
              { onSuccess: () => setMessage(item.clientName + ' の接続を無効にしました。') })}>接続を無効にする</Button>}
          </li>)}
        </ul>
        <Feedback error={connections.error ?? disable.error} />
      </section>
      <section className="space-y-2 px-4 py-4">
        <h2 className="section-title">データ管理</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant={calendarPrimary ? 'secondary' : 'primary'} disabled={busy} onClick={() => download('json')}>JSON を保存</Button>
          <Button disabled={busy} onClick={() => download('csv')}>CSV を保存</Button>
          <Button variant="ghost" className="text-rose-800" disabled={busy} onClick={() => setConfirmReset(true)}>データを初期化</Button>
        </div>
        <Feedback error={dataExport.error} message={message} />
      </section>
    </div>}
    {confirmReset && <ModalDialog title="データの初期化" onClose={() => setConfirmReset(false)}>
      <InfoTip label="初期化で消えるデータ">追加や編集をしたデータを消去して初期状態に戻します。</InfoTip>
      <Button variant="primary" disabled={busy} onClick={() => reset.mutate(undefined, { onSuccess: () => {
        setAdding(false)
        setConfirmReset(false)
        setMessage('データを初期化しました。')
      } })}>データを初期化</Button>
      <Feedback error={reset.error} />
    </ModalDialog>}
  </div>
}
