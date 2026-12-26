import { Check } from 'lucide-react'
import { APP_ONLY_COLOR_SWATCHES, GOOGLE_CALENDAR_EVENT_COLORS } from '@shiftwithme/domain'
import { GoogleCalendarLogo } from './BrandLogos'
import { cn } from './cn'

const appColorNames = ['スレート', '深い青', '青緑', 'オリーブ', '琥珀', '深い赤', 'プラム']

export function ColorDot({ hex }: { hex: string }) {
  return <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: hex }} />
}

export function AppColorPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <div className="flex flex-wrap items-center gap-1" role="group" aria-label="表示色">
    {APP_ONLY_COLOR_SWATCHES.map((hex, index) => <button key={hex} type="button" aria-label={appColorNames[index]}
      aria-pressed={value.toLowerCase() === hex} onClick={() => onChange(hex)}
      className={cn('grid size-11 place-items-center rounded-lg', value.toLowerCase() === hex && 'bg-stone-100 ring-1 ring-inset ring-zinc-900')}>
      <span className="grid size-6 place-items-center rounded-full text-white" style={{ backgroundColor: hex }}>
        {value.toLowerCase() === hex && <Check size={14} aria-hidden="true" />}
      </span>
    </button>)}
    <input type="color" aria-label="任意の色" value={value} onChange={(event) => onChange(event.target.value)}
      className="h-11 w-11 cursor-pointer rounded-lg border border-stone-200 bg-white p-1" />
  </div>
}

export function GoogleColorPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <div role="group" aria-label="Google カレンダーの予定色">
    <div className="mb-2 flex items-center gap-2 text-sm font-medium"><GoogleCalendarLogo />予定色</div>
    <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
      {GOOGLE_CALENDAR_EVENT_COLORS.map(({ id, name, hex }) => <button key={id} type="button" aria-pressed={id === value}
        onClick={() => onChange(id)}
        className={cn('flex min-h-11 items-center gap-2 rounded-lg border border-stone-200 px-2 text-left text-xs font-medium',
          id === value && 'border-teal-200 bg-teal-50 text-teal-950')}>
        <ColorDot hex={hex} />{name}
        {id === value && <Check size={12} className="ml-auto shrink-0" aria-hidden="true" />}
      </button>)}
    </div>
  </div>
}
