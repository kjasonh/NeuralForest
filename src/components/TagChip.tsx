import { Pencil, Sparkle, X } from 'lucide-react'
import type { TagSource } from '@/lib/documents/types'
import { cn } from '@/lib/utils'

interface FilterChipProps {
  name: string
  count: number
  selected: boolean
  onToggle: () => void
}

/** 왼쪽 찾기 패널에서 태그로 거를 때 쓰는 버튼입니다. */
export function FilterTagChip({ name, count, selected, onToggle }: FilterChipProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={selected}
      className={cn(
        'inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors',
        selected
          ? 'border-rose bg-rose text-rose-ink hover:bg-pink'
          : 'border-line text-sub hover:bg-hover',
      )}
    >
      {name}
      <span className={cn('text-[11px]', selected ? 'text-rose-ink' : 'text-faint')}>{count}</span>
    </button>
  )
}

const SOURCE_STYLE: Record<TagSource, string> = {
  ai: 'border-transparent bg-pink text-rose-ink dark:bg-selected dark:text-accent-text',
  rule: 'border-dashed border-faint bg-transparent text-sub',
  manual: 'border-mauve bg-transparent text-text',
}

interface TagChipProps {
  name: string
  source: TagSource
  onRemove?: () => void
}

/** 문서에 붙은 태그입니다. 색을 몰라도 구분되도록 종류마다 모양이 다릅니다. */
export function TagChip({ name, source, onRemove }: TagChipProps) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1 rounded-md border pr-1 pl-2 text-xs',
        SOURCE_STYLE[source],
        !onRemove && 'pr-2',
      )}
    >
      {source === 'ai' && <Sparkle className="size-3 fill-current" aria-hidden />}
      {source === 'manual' && <Pencil className="size-3" aria-hidden />}
      {name}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`${name} 태그 지우기`}
          className="inline-flex size-4 items-center justify-center rounded-full text-current hover:bg-line hover:text-text"
        >
          <X className="size-3" aria-hidden />
        </button>
      )}
    </span>
  )
}
