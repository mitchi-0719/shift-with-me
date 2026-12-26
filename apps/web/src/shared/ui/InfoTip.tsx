import { useId, useState, type ReactNode } from 'react'
import { Info } from 'lucide-react'
import { Button } from './Button'

export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const id = useId()
  const [open, setOpen] = useState(false)

  return <div>
    <Button variant="ghost" className="px-2 text-stone-600" aria-label={label} aria-expanded={open}
      aria-controls={id} onClick={() => setOpen(!open)}>
      <Info size={16} aria-hidden="true" />
    </Button>
    <div id={id} hidden={!open} className="rounded-lg bg-stone-100 p-3 text-sm text-stone-700">{children}</div>
  </div>
}
