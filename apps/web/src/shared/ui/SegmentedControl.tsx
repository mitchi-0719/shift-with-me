import { cn } from './cn'

export function SegmentedControl<T extends string>({ label, options, value, onChange }: {
  label: string
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-stone-100 p-1">
    {options.map((option) => <button type="button" key={option.value} aria-pressed={option.value === value}
      onClick={() => onChange(option.value)} className={cn('min-h-11 rounded-md px-1 text-xs font-medium sm:px-3 sm:text-sm',
        option.value === value ? 'bg-white text-zinc-900 shadow-xs' : 'text-stone-600 hover:bg-stone-200/60')}>
      {option.label}
    </button>)}
  </div>
}
