import type { ReactNode } from 'react'
import { cn } from './cn'

const styles = {
  warning: 'bg-amber-50 text-amber-900',
  danger: 'bg-rose-50 text-rose-800',
  neutral: 'bg-stone-100 text-stone-700',
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: keyof typeof styles }) {
  return <span className={cn('inline-flex max-w-full items-center rounded-full px-2 py-1 text-xs font-medium', styles[tone])}>
    {children}
  </span>
}
