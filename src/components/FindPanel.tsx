import { Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FilterTagChip } from '@/components/TagChip'
import { findSnippet } from '@/lib/documents/rules'
import type { Doc } from '@/lib/documents/types'
import { cn } from '@/lib/utils'

interface Props {
  allDocs: Doc[]
  docs: Doc[]
  tagCounts: { name: string; count: number }[]
  query: string
  onQueryChange: (query: string) => void
  selectedTags: string[]
  onToggleTag: (name: string) => void
  onClearFilters: () => void
  selectedId: string
  onSelect: (id: string) => void
  className?: string
}

export function FindPanel({
  allDocs,
  docs,
  tagCounts,
  query,
  onQueryChange,
  selectedTags,
  onToggleTag,
  onClearFilters,
  selectedId,
  onSelect,
  className,
}: Props) {
  const filtering = query.trim() !== '' || selectedTags.length > 0

  return (
    <aside
      aria-label="문서 찾기"
      className={cn('flex w-72 shrink-0 flex-col border-r border-line bg-side', className)}
    >
      <div className="flex flex-col gap-3 border-b border-line p-3">
        <label className="relative block">
          <span className="sr-only">제목, 태그, 본문에서 찾기</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="제목, 태그, 본문에서 찾기"
            className="h-9 w-full rounded-md border border-line bg-raise pr-3 pl-9 text-[13px] text-text placeholder:text-faint focus-visible:border-rose focus-visible:outline-none"
          />
        </label>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="태그로 거르기">
          {tagCounts.map((tag) => (
            <FilterTagChip
              key={tag.name}
              name={tag.name}
              count={tag.count}
              selected={selectedTags.includes(tag.name)}
              onToggle={() => onToggleTag(tag.name)}
            />
          ))}
        </div>
      </div>

      <div className="flex h-9 shrink-0 items-center justify-between px-4 text-xs text-sub">
        <span aria-live="polite">
          문서 {filtering ? `${docs.length}/${allDocs.length}` : allDocs.length}
        </span>
        {filtering && (
          <Button
            variant="ghost"
            onClick={onClearFilters}
            className="h-6 gap-1 rounded-md px-2 text-xs text-accent-text hover:bg-hover"
          >
            <X aria-hidden />
            조건 지우기
          </Button>
        )}
      </div>

      <ul className="thin-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {docs.map((doc) => {
          const snippet = findSnippet(doc, query)
          const active = doc.id === selectedId
          return (
            <li key={doc.id}>
              <button
                type="button"
                onClick={() => onSelect(doc.id)}
                aria-current={active ? 'true' : undefined}
                className={cn(
                  'flex w-full gap-3 rounded-md px-2 py-1.5 text-left transition-colors',
                  active ? 'bg-selected' : 'hover:bg-hover',
                )}
              >
                <span className="w-7 shrink-0 pt-0.5 text-[10px] font-semibold text-faint">
                  {doc.type.toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] leading-snug font-medium text-text">{doc.title}</span>
                  <span className="block truncate text-[11px] leading-snug text-faint">
                    {doc.status === 'analyzing' ? (
                      <span className="animate-[pulse-soft_1.4s_ease-in-out_infinite] text-accent-text">
                        AI가 태그를 붙이는 중
                      </span>
                    ) : doc.tags.length > 0 ? (
                      doc.tags.map((t) => t.name).join(', ')
                    ) : (
                      '태그 없음'
                    )}
                  </span>
                  {snippet && (
                    <span className="mt-1 block text-[11px] leading-snug text-sub">
                      {snippet.before}
                      <mark className="rounded-sm bg-rose px-0.5 text-rose-ink">{snippet.match}</mark>
                      {snippet.after}
                    </span>
                  )}
                </span>
              </button>
            </li>
          )
        })}
        {docs.length === 0 && (
          <li className="px-3 py-8 text-center text-xs leading-relaxed text-sub">
            조건에 맞는 문서가 없습니다.
          </li>
        )}
      </ul>
    </aside>
  )
}
