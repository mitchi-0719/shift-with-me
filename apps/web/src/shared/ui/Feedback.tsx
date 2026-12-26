import { errorMessage } from '@/shared/lib/format'

export function Feedback({ error, message }: { error?: unknown; message?: string }) {
  if (!error && !message) return null
  return <div role="status" aria-live="polite" className={error ? 'text-sm font-medium text-rose-800' : 'text-sm text-stone-700'}>
    {error ? errorMessage(error) : message}
  </div>
}
