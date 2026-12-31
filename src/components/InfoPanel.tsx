import { useRef, useState, type FormEvent } from 'react'
import { Maximize, Trash2, X } from 'lucide-react'
import { Crown, typeLabel } from '@/components/Card'
import { Button } from '@/components/ui/button'
import { TagChip } from '@/components/TagChip'
import type { Doc, RelatedDoc, TagSource } from '@/lib/documents/types'
import { TIER_NAMES } from '@/lib/packs/palette'
import type { HomeWhy, Tier } from '@/lib/packs/types'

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

const HOME_WHY: Record<HomeWhy, string> = {
  manual: '직접 고른 대표 팩입니다.',
  said: '제목과 본문에 팩 이름이 가장 많이 나와 대표로 정했습니다.',
  near: '글이 가장 비슷한 문서가 모인 팩을 대표로 정했습니다.',
  one: '이 팩에만 들어 있습니다.',
}
const TIERS: Tier[] = [0, 1, 2, 3, 4]

export interface PackInfo {
  autoTier: Tier
  /** 다른 문서와 겹치는 태그 수 */
  score: number
  /** 점수의 순위 */
  rank: number
  docCount: number
  /** 들어 있는 카드팩 */
  packs: string[]
  home?: string
  why?: HomeWhy
}

/** PDF를 화면 가득 보여 줍니다. Esc를 누르면 돌아옵니다. 크롬의 발표 기능은 화면 안에 넣은 PDF에서는 꺼져 있습니다. */
async function fillScreen(button: HTMLButtonElement) {
  const view = button.closest('[role=dialog]')?.querySelector<HTMLElement>('[data-pdf]')
  if (!view) return
  try {
    await view.requestFullscreen()
  } catch {
    return
  }
  // 화살표와 Page Down으로 바로 넘길 수 있게 PDF에 초점을 줍니다.
  view.querySelector('iframe')?.focus()
  const onChange = () => {
    if (document.fullscreenElement) return
    document.removeEventListener('fullscreenchange', onChange)
    button.focus({ preventScroll: true })
  }
  document.addEventListener('fullscreenchange', onChange)
}

interface Props {
  doc: Doc
  related: RelatedDoc[]
  onSelect: (id: string) => void
  onRemoveTag: (name: string) => void
  onAddTags: (raw: string) => void
  packs: PackInfo
  onPickTier: (tier: Tier | null) => void
  onPickHome: (name: string) => void
  onClose: () => void
  /** 저장하거나 분석하는 중이면 지울 수 없습니다. */
  canDelete: boolean
  onDelete: () => void
}

export function InfoPanel({
  doc,
  related,
  onSelect,
  onRemoveTag,
  onAddTags,
  packs,
  onPickTier,
  onPickHome,
  onClose,
  canDelete,
  onDelete,
}: Props) {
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
      className="thin-scroll h-full overflow-y-auto border-l border-line bg-side select-text"
    >
      <section className="border-b border-line p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-[13px] font-semibold">문서 정보</h3>
          {doc.type === 'pdf' && (
            <button
              type="button"
              onClick={(event) => void fillScreen(event.currentTarget)}
              aria-label="전체화면으로 보기"
              title="전체화면으로 보기"
              className="mr-2 ml-auto grid size-8 place-items-center rounded-full bg-hover text-text hover:bg-line"
            >
              <Maximize className="size-4" aria-hidden />
            </button>
          )}
          <button
            type="button"
            data-close
            onClick={onClose}
            aria-label="문서 닫기"
            title="문서 닫기"
            className="grid size-8 place-items-center rounded-full bg-hover text-text hover:bg-line"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <dl className="grid grid-cols-[72px_1fr] items-center gap-y-2 text-xs">
          {doc.type === 'pdf' && (
            <>
              <dt className="self-start text-faint">제목</dt>
              <dd className="text-pretty [overflow-wrap:anywhere]">{doc.title}</dd>
            </>
          )}
          <dt className="text-faint">형식</dt>
          <dd>{typeLabel(doc)}</dd>
          <dt className="text-faint">추가한 시각</dt>
          <dd>{formatAddedAt(doc.addedAt)}</dd>
          {doc.driveFileId && (
            <>
              <dt className="text-faint">원본</dt>
              <dd>내 구글 드라이브</dd>
            </>
          )}
          <dt className="text-faint">
            <label htmlFor="tier">카드 등급</label>
          </dt>
          <dd>
            <select
              id="tier"
              value={doc.tierPick ?? 'auto'}
              onChange={(event) => onPickTier(event.target.value === 'auto' ? null : (Number(event.target.value) as Tier))}
              className="h-7 rounded-md border border-line bg-raise px-1.5 text-text"
            >
              <option value="auto">자동 ({TIER_NAMES[packs.autoTier]})</option>
              {TIERS.map((tier) => (
                <option key={tier} value={tier}>
                  {TIER_NAMES[tier]}
                </option>
              ))}
            </select>
          </dd>
        </dl>
        <p className="mt-2 text-xs leading-[18px] text-faint">
          {doc.tierPick !== null
            ? '직접 고른 등급입니다.'
            : packs.score > 0
              ? `다른 문서와 겹치는 태그 ${packs.score}개. 문서 ${packs.docCount}개 가운데 ${packs.rank}번째입니다.`
              : '이어진 문서가 없습니다.'}
        </p>
      </section>

      {packs.packs.length > 0 && (
        <section className="border-b border-line px-2 py-4">
          <h3 id="packs-of-doc" className="mx-2 mb-1.5 text-[13px] font-semibold">
            들어 있는 팩
          </h3>
          <div role="radiogroup" aria-labelledby="packs-of-doc">
            {packs.packs.map((name) => (
              <label key={name} className="flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-xs hover:bg-hover">
                <input
                  type="radio"
                  name="home"
                  checked={name === packs.home}
                  onChange={() => onPickHome(name)}
                  className="size-3.5 flex-none accent-[#cfa95f]"
                />
                <span className="min-w-0 flex-1 truncate">{name}</span>
                {name === packs.home && (
                  <span className="card-chip-home inline-flex h-[22px] items-center gap-1 rounded-[11px] border px-2 leading-none">
                    <Crown />
                    대표
                  </span>
                )}
              </label>
            ))}
          </div>
          {packs.why && <p className="mx-2 mt-1.5 text-xs leading-[18px] text-faint">{HOME_WHY[packs.why]}</p>}
        </section>
      )}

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
          <p className="text-xs leading-relaxed text-sub">
            {doc.status === 'analyzing' && !doc.unsaved ? '태그가 붙으면 여기에 나타납니다.' : '태그가 겹치는 문서가 없습니다.'}
          </p>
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

      <section className="border-t border-line p-4">
        <Button
          variant="outline"
          disabled={!canDelete}
          onClick={onDelete}
          className="h-9 rounded-md border-line bg-transparent px-3 text-xs text-accent-text hover:bg-hover"
        >
          <Trash2 aria-hidden />
          문서 지우기
        </Button>
        {!canDelete && <p className="mt-2 text-xs text-sub">분석이 끝나면 지울 수 있습니다.</p>}
      </section>
    </aside>
  )
}
