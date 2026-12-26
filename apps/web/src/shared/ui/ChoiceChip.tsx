import type { ComponentProps } from 'react'
import { cn } from './cn'

export function ChoiceChip({ selected, className, ...props }: Omit<ComponentProps<'button'>, 'type' | 'aria-pressed'> & {
  selected: boolean
}) {
  return <button type="button" aria-pressed={selected} className={cn(
    'flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3 text-sm font-medium disabled:opacity-50',
    selected ? 'border-teal-200 bg-teal-50 text-teal-950' : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50',
    className,
  )} {...props} />
}
