import { Button } from './Button'

export const initialListLimit = 6

export function MoreButton({ count, expanded, onToggle }: { count: number; expanded: boolean; onToggle: () => void }) {
  if (count <= initialListLimit) return null
  return <Button variant="ghost" aria-expanded={expanded} onClick={onToggle}>
    {expanded ? '折りたたむ' : `さらに表示（他 ${count - initialListLimit} 件）`}
  </Button>
}
