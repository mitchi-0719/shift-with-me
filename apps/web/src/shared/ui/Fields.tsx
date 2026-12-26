import { useId, type ComponentProps } from 'react'

export function Field({ label, ...props }: ComponentProps<'input'> & { label: string }) {
  const id = useId()
  return <div className="field"><label htmlFor={id}>{label}</label><input {...props} id={id} className="control" /></div>
}

export function SelectField({ label, children, ...props }: ComponentProps<'select'> & { label: string }) {
  const id = useId()
  return <div className="field"><label htmlFor={id}>{label}</label><select {...props} id={id} className="control">{children}</select></div>
}

export function CheckField({ label, ...props }: ComponentProps<'input'> & { label: string }) {
  const id = useId()
  return <div className="flex min-h-11 items-center gap-2 text-sm">
    <input {...props} type="checkbox" id={id} className="w-4 shrink-0 accent-teal-700" />
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center">{label}</label>
  </div>
}
