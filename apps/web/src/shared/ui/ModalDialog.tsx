import { useEffect, useId, useRef, type ReactNode } from 'react'
import { Button } from './Button'

export function ModalDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const outsidePress = useRef<number | null>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    const trigger = document.activeElement
    if (dialog && !dialog.open) dialog.showModal()
    return () => {
      queueMicrotask(() => {
        if (dialog?.isConnected || document.querySelector('dialog:modal')) return
        if (document.activeElement === document.body && trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
      })
    }
  }, [])

  function outside(dialog: HTMLDialogElement, x: number, y: number) {
    const bounds = dialog.getBoundingClientRect()
    return x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom
  }

  return <dialog ref={ref} aria-labelledby={titleId} closedby="any"
    className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-2xl rounded-b-none border-0 bg-white p-0 text-zinc-900 sm:m-auto sm:max-w-lg sm:rounded-2xl"
    onPointerDown={(event) => {
      if ('closedBy' in HTMLDialogElement.prototype || !event.isPrimary || event.button !== 0) return
      outsidePress.current = outside(event.currentTarget, event.clientX, event.clientY) ? event.pointerId : null
    }}
    onPointerUp={(event) => {
      if ('closedBy' in HTMLDialogElement.prototype) return
      if (outsidePress.current === event.pointerId && outside(event.currentTarget, event.clientX, event.clientY)) {
        event.currentTarget.close()
      }
      outsidePress.current = null
    }}
    onPointerCancel={() => { outsidePress.current = null }}
    onClose={(event) => {
      event.currentTarget.returnValue = ''
      onClose()
    }}>
    <header className="sticky top-0 z-10 border-b border-stone-200/90 bg-white px-4 sm:px-6">
      <div className="flex items-center justify-between gap-4 py-1">
        <h1 id={titleId} className="text-xl font-bold">{title}</h1>
        <Button variant="ghost" aria-label="閉じる" onClick={() => ref.current?.close()}>閉じる</Button>
      </div>
    </header>
    <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">{children}</div>
  </dialog>
}
