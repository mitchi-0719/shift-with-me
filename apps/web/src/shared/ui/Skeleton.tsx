import { cn } from './cn'

export function Skeleton({ className }: { className: string }) {
  return <div role="status" aria-label="読み込み中" className={cn('rounded-lg bg-stone-200/60', className)} />
}
