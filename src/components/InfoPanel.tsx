import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { TagChip } from '@/components/TagChip'
import {
  formatAddedAt,
  TAG_KIND_LABEL,
  TAG_KIND_ORDER,
  type Doc,
  type RelatedDoc,
} from '@/lib/documents'
import { cn } from '@/lib/utils'

interface Props {
  doc: Doc
  related: RelatedDoc[]
  onSelect: (id: number) => void
  onRemoveTag: (name: string) => void
  onAddTags: (raw: string) => void
  className?: string
}

export function InfoPanel({ doc, related, onSelect, onRemoveTag, onAddTags, className }: Props) {
  const [draft, setDraft] = useState('')

  const submit = (event: FormEvent) => {
    event.preventDefault()
    onAddTags(draft)
    setDraft('')
  }

  const groups = TAG_KIND_ORDER.map((kind) => ({
    kind,
    tags: doc.tags.filter((t) => t.kind === kind),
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
          <dd>{doc.format === 'MD' ? 'MD' : 'PDF'}</dd>
          <dt className="text-faint">추가한 시각</dt>
          <dd>{formatAddedAt(doc)}</dd>
        </dl>
      </section>

      <section className="border-b border-line p-4">
        <h3 className="mb-3 text-[13px] font-semibold">태그</h3>
        {groups.length === 0 && <p className="mb-3 text-xs text-sub">아직 붙은 태그가 없습니다.</p>}
        <div className="flex flex-col gap-3">
          {groups.map((group) => (
            <div key={group.kind}>
              <p className="mb-1.5 text-xs text-faint">{TAG_KIND_LABEL[group.kind]}</p>
              <div className="flex flex-wrap gap-1.5">
                {group.tags.map((tag) => (
                  <TagChip
                    key={tag.name}
                    name={tag.name}
                    kind={tag.kind}
                    onRemove={() => onRemoveTag(tag.name)}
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
