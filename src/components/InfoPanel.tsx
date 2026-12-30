import { useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { TagChip } from '@/components/TagChip'
import type { Doc, RelatedDoc, TagSource } from '@/lib/documents/types'
import { cn } from '@/lib/utils'

const TAG_GROUPS: { source: TagSource; label: string }[] = [
  { source: 'ai', label: 'AI 태그' },
  { source: 'rule', label: '간이 태그' },
  { source: 'manual', label: '직접 붙인 태그' },
]

const formatAddedAt = (addedAt: string) =>
  new Intl.DateTimeFormat('ko-KR', {
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(addedAt))

interface Props {
  doc: Doc
  related: RelatedDoc[]
  onSelect: (id: string) => void
  onRemoveTag: (name: string) => void
  onAddTags: (raw: string) => void
  className?: string
}

export function InfoPanel({ doc, related, onSelect, onRemoveTag, onAddTags, className }: Props) {
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    onAddTags(draft)
    setDraft('')
  }

  const groups = TAG_GROUPS.map((group) => ({
    ...group,
    tags: doc.tags.filter((t) => t.source === group.source),
  })).filter((g) => g.tags.length > 0)

  return (
    <aside
      aria-label="문서 정보"
      className={cn('thin-scroll w-[300px] shrink-0 overflow-y-auto border-l border-line bg-side', className)}
    >
      <section className="border-b border-line p-4">
        <h3 className="mb-3 text-[13px] font-semibold">문서 정보</h3>
        <dl className="grid grid-cols-[72px_1fr] gap-y-2 text-xs">
          <dt className="text-faint">형식</dt>
          <dd>{doc.type.toUpperCase()}</dd>
          <dt className="text-faint">추가한 시각</dt>
          <dd>{formatAddedAt(doc.addedAt)}</dd>
          {doc.driveFileId && (
            <>
              <dt className="text-faint">원본 위치</dt>
              <dd>내 구글 드라이브</dd>
            </>
          )}
        </dl>
      </section>

      <section className="border-b border-line p-4">
        <h3 className="mb-3 text-[13px] font-semibold">태그</h3>
        {groups.length === 0 &&
          (doc.status === 'analyzing' && !doc.unsaved ? (
            <p className="mb-3 text-xs text-accent-text">분석 중</p>
          ) : (
            <p className="mb-3 text-xs leading-relaxed text-sub">
              <strong className="block font-semibold text-text">태그 없음</strong>
              아래에 직접 붙이면 관련 문서가 이어집니다.
            </p>
          ))}
        <div className="flex flex-col gap-3">
          {groups.map((group) => (
            <div key={group.source}>
              <p className="mb-1.5 text-xs text-faint">{group.label}</p>
              <div className="flex flex-wrap gap-1.5">
                {group.tags.map((tag) => (
                  <TagChip
                    key={tag.name}
                    name={tag.name}
                    source={tag.source}
                    onRemove={() => {
                      onRemoveTag(tag.name)
                      // 누른 버튼이 사라지므로 키보드 위치를 입력창으로 옮깁니다.
                      inputRef.current?.focus()
                    }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
        <form onSubmit={submit} className="mt-3 flex gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">태그 직접 붙이기</span>
            <input
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={60}
              placeholder="태그 직접 붙이기"
              className="h-9 w-full rounded-md border border-line bg-raise px-3 text-xs text-text placeholder:text-faint focus-visible:border-rose focus-visible:outline-none"
            />
          </label>
          <Button
            type="submit"
            variant="outline"
            disabled={draft.trim() === ''}
            className="h-9 rounded-md border-line bg-transparent px-3 text-xs text-text hover:bg-hover"
          >
            추가
          </Button>
        </form>
      </section>

      <section className="p-4">
        <h3 className="mb-2 text-[13px] font-semibold">관련 문서</h3>
        {related.length === 0 ? (
          <p className="text-xs leading-relaxed text-sub">태그가 겹치는 문서가 없습니다.</p>
        ) : (
          <ul>
            {related.map(({ doc: other, shared }) => (
              <li key={other.id}>
                <button
                  type="button"
                  onClick={() => onSelect(other.id)}
                  className="-mx-2 block w-[calc(100%+1rem)] rounded-md px-2 py-2 text-left hover:bg-hover"
                >
                  <span className="block text-xs text-text">{other.title}</span>
                  <span className="mt-0.5 block text-[11px] text-accent-text">{shared.join(', ')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  )
}
