import type { ComponentProps } from 'react'
import { cn } from './cn'

const styles = {
  primary: 'bg-zinc-900 text-white hover:bg-zinc-800',
  secondary: 'border border-stone-300 bg-white text-stone-800 hover:bg-stone-100',
  ghost: 'text-zinc-800 hover:bg-stone-50',
  danger: 'border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100',
}

export function Button({ variant = 'secondary', className, type = 'button', ...props }: ComponentProps<'button'> & {
  variant?: keyof typeof styles
}) {
  return <button type={type} className={cn(
    'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50',
    styles[variant], className,
  )} {...props} />
}
