import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FilterTagChip } from '@/components/TagChip'
import { findSnippet, listTags, MAX_QUERY } from '@/lib/documents/rules'
import type { BodyHit, Doc, TagCount } from '@/lib/documents/types'
import type { Hits, SearchState } from '@/lib/documents/use-body-search'
import { cn } from '@/lib/utils'

interface Props {
  allDocs: Doc[]
  docs: Doc[]
  tagCounts: TagCount[]
  query: string
  /** 서버의 본문에서 찾은 곳 */
  hits: Hits
  searchState: SearchState
  onQueryChange: (query: string) => void
  selectedTags: string[]
  onToggleTag: (name: string) => void
  onClearFilters: () => void
  selectedId: string | undefined
  onSelect: (id: string) => void
  /** 목록의 문서에 마우스를 올렸을 때. 그래프가 그 문서의 연결을 보여 줍니다. */
  onPeek?: (id: string | null) => void
  className?: string
}

export function FindPanel({
  allDocs,
  docs,
  tagCounts,
  query,
  hits,
  searchState,
  onQueryChange,
  selectedTags,
  onToggleTag,
  onClearFilters,
  selectedId,
  onSelect,
  onPeek,
  className,
}: Props) {
  const [expanded, setExpanded] = useState(false)
  const latest = useRef({ onSelect, onPeek })
  useLayoutEffect(() => {
    latest.current = { onSelect, onPeek }
  })
  const select = useCallback((id: string) => latest.current.onSelect(id), [])
  const peek = useCallback((id: string | null) => latest.current.onPeek?.(id), [])
  const { tags, hiddenCount, canCollapse } = listTags(tagCounts, selectedTags, expanded)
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
            maxLength={MAX_QUERY}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="제목, 태그, 본문에서 찾기"
            className="h-9 w-full rounded-md border border-line bg-raise pr-3 pl-9 text-[13px] text-text placeholder:text-faint focus-visible:border-rose focus-visible:outline-none"
          />
        </label>
        <div
          className="thin-scroll flex max-h-[40vh] flex-wrap gap-1.5 overflow-y-auto p-0.5"
          role="group"
          aria-label="태그로 거르기"
        >
          {tags.map((tag) => (
            <FilterTagChip
              key={tag.name}
              name={tag.name}
              count={tag.count}
              selected={selectedTags.includes(tag.name)}
              onToggle={() => onToggleTag(tag.name)}
            />
          ))}
          {(hiddenCount > 0 || canCollapse) && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
              className="h-6 rounded-full px-2 text-xs text-accent-text hover:bg-hover"
            >
              {expanded ? '접기' : `더 보기 ${hiddenCount}`}
            </button>
          )}
        </div>
      </div>

      <div className="flex h-9 shrink-0 items-center justify-between px-4 text-xs text-sub">
        <span aria-live="polite">
          문서 {filtering ? `${docs.length} / ${allDocs.length}` : allDocs.length}
          {searchState === 'busy' && <span className="ml-2 text-faint">본문 찾는 중</span>}
        </span>
        {filtering && docs.length > 0 && (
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

      {(searchState === 'failed' || searchState === 'limit') && (
        <p role="alert" className="px-4 pb-2 text-xs leading-relaxed text-accent-text">
          {searchState === 'limit'
            ? '오늘은 본문에서 더 찾을 수 없습니다. 제목과 태그에서만 찾습니다'
            : '본문에서 찾지 못했습니다. 제목과 태그에서만 찾았습니다'}
        </p>
      )}

      <ul className="thin-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {docs.map((doc) => (
          <DocRow
            key={doc.id}
            doc={doc}
            snippet={findSnippet(doc, query) ?? (query.trim() ? hits.get(doc.id) : undefined)}
            active={doc.id === selectedId}
            onSelect={select}
            onPeek={peek}
          />
        ))}
        {docs.length === 0 && (
          <li className="px-3 py-8 text-center text-xs leading-relaxed text-sub">
            {filtering ? (
              <>
                <p>{searchState === 'busy' ? '찾는 중입니다' : '찾는 문서가 없습니다'}</p>
                <Button
                  variant="outline"
                  onClick={onClearFilters}
                  className="mt-3 h-8 rounded-md border-line bg-transparent px-3 text-xs text-text hover:bg-hover"
                >
                  조건 지우기
                </Button>
              </>
            ) : (
              '아직 문서가 없습니다. PDF나 MD 파일을 끌어다 놓으세요'
            )}
          </li>
        )}
      </ul>
    </aside>
  )
}

interface DocRowProps {
  doc: Doc
  snippet: BodyHit | undefined
  active: boolean
  onSelect: (id: string) => void
  onPeek: (id: string | null) => void
}

/** 문서가 1,000개여도 화면을 옮길 때마다 모든 줄을 다시 만들지 않습니다. */
const DocRow = memo(function DocRow({ doc, snippet, active, onSelect, onPeek }: DocRowProps) {
  return (
    <li className="[contain-intrinsic-size:auto_45px] [content-visibility:auto]">
      <button
        type="button"
        onClick={() => onSelect(doc.id)}
        onPointerEnter={() => onPeek(doc.id)}
        onPointerLeave={() => onPeek(null)}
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
            {doc.unsaved ? (
              <span className="text-accent-text">저장 실패</span>
            ) : doc.status === 'analyzing' ? (
              <span className="animate-[pulse-soft_1.4s_ease-in-out_infinite] text-accent-text">
                분석 중
              </span>
            ) : doc.tags.length > 0 ? (
              doc.tags.map((t) => t.name).join(', ')
            ) : (
              '태그 없음'
            )}
          </span>
          {snippet && (
            <span className="mt-1 block text-[11px] leading-snug text-sub">
              {doc.type === 'pdf' && <span className="mr-1 text-faint">{snippet.page}쪽</span>}
              {snippet.before}
              <mark className="rounded-sm bg-rose px-0.5 text-rose-ink">{snippet.match}</mark>
              {snippet.after}
            </span>
          )}
        </span>
      </button>
    </li>
  )
})
