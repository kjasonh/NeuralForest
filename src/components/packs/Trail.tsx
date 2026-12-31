import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ChevronLeft, Pencil } from 'lucide-react'
import { isTop, parentOf, TOP, type Nav } from '@/lib/packs/layout'
import { PACK_COLORS } from '@/lib/packs/palette'
import type { PackModel } from '@/lib/packs/rules'
import { cn } from '@/lib/utils'

interface Props {
  model: PackModel
  nav: Nav
  /** 연 상자의 이름 */
  name: string
  /** 연 카드팩에 보이는 문서 수 */
  docs: number
  /** 찾는 중이면 그 가운데 맞는 문서 수 */
  found: number | null
  /** 카드가 이 아래로 지나가는지 */
  raised: boolean
  showAll: boolean
  onNav: (nav: Nav) => void
  onRename: (packId: string, name: string) => void
  onRecolor: (packId: string) => void
  onToggleShowAll: () => void
  /** 이 카드팩에서 시작하는 그래프로 갑니다. */
  onExplore: (tag: string) => void
}

/** 지금 위치. 앞 단계를 누르면 그 단계로 갑니다. */
export function Trail({ model, nav, name, docs, found, raised, showAll, onNav, onRename, onRecolor, onToggleShowAll, onExplore }: Props) {
  // 스크롤해 카드가 아래로 지나가면 글자가 읽히도록 바탕을 깝니다.
  const backing = raised && 'rounded-lg border border-line bg-raise'
  const [draft, setDraft] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const pencil = useRef<HTMLButtonElement>(null)
  const group = model.groups.find((g) => g.id === nav.big)
  const mates = model.boxes.filter((b) => b.group.id === nav.big)
  const button = 'h-8 flex-none rounded-md border border-line bg-raise px-3 text-[13px] font-medium hover:bg-hover'
  const step = 'h-8 max-w-[340px] truncate rounded-md px-2 text-sub hover:bg-hover hover:text-text'
  const icon = 'grid size-8 flex-none place-items-center rounded-md text-sub hover:bg-hover hover:text-text'
  const slash = (
    <span aria-hidden className="text-faint">
      /
    </span>
  )

  // 다른 단계로 가면 이름 바꾸기를 그만둡니다.
  const place = `${nav.big}|${nav.no}|${nav.pack}`
  const [lastPlace, setLastPlace] = useState(place)
  if (place !== lastPlace) {
    setLastPlace(place)
    setDraft(null)
  }
  const naming = draft !== null
  useEffect(() => {
    if (naming) input.current?.select()
  }, [naming])

  const finish = () => {
    setDraft(null)
    requestAnimationFrame(() => pencil.current?.focus())
  }
  const save = (event: FormEvent) => {
    event.preventDefault()
    // 그대로 두고 저장하면 처음 이름을 굳히지 않습니다.
    if (group && draft !== null && draft.trim() !== name) onRename(group.id, draft)
    finish()
  }

  if (model.groups.length === 0) return null
  if (isTop(nav)) {
    return (
      <nav aria-label="지금 위치" data-chrome className={cn('absolute top-3 left-4 z-[100] text-[13px]', backing)}>
        <span className="block px-2 py-1.5 text-sub">모든 상자</span>
      </nav>
    )
  }
  return (
    <nav aria-label="지금 위치" data-chrome className={cn('absolute top-3 left-4 z-[100] flex max-w-[calc(100%-2rem)] items-center gap-0.5 text-[13px]', backing)}>
      <button type="button" data-back onClick={() => onNav(parentOf(nav))} aria-label="한 단계 위로" className={cn(icon, 'text-text')}>
        <ChevronLeft className="size-4" aria-hidden />
      </button>
      <button type="button" onClick={() => onNav(TOP)} className={cn(step, 'flex-none')}>
        모든 상자
      </button>
      {slash}
      {nav.loose && <span className="px-2 font-semibold">팩에 없는 문서</span>}
      {group && naming && (
        <form
          onSubmit={save}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return
            event.stopPropagation()
            finish()
          }}
          className="ml-1.5 flex gap-1.5"
        >
          <input
            ref={input}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={60}
            autoFocus
            aria-label="큰 팩 이름"
            placeholder="비우면 든 카드팩의 이름으로 적습니다"
            className="h-8 w-[270px] rounded-md border border-mauve bg-bg px-2.5 text-text placeholder:text-faint"
          />
          <button type="submit" className="h-8 rounded-md bg-rose px-3 font-semibold text-rose-ink hover:bg-pink">
            저장
          </button>
        </form>
      )}
      {group && !naming && (
        <button
          type="button"
          onClick={() => onNav({ ...nav, pack: null })}
          aria-current={nav.pack === null ? 'true' : undefined}
          title={name}
          className={cn(step, nav.pack === null && 'font-semibold text-text')}
        >
          {name}
        </button>
      )}
      {group && !naming && nav.pack === null && (
        <>
          <button
            ref={pencil}
            type="button"
            onClick={() => setDraft(name)}
            aria-label="큰 팩 이름 바꾸기"
            title="큰 팩 이름 바꾸기"
            className={icon}
          >
            <Pencil className="size-[13px]" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => onRecolor(group.id)}
            aria-label={`큰 팩 색 바꾸기, 지금 ${PACK_COLORS[group.color].name}`}
            title={`큰 팩 색 바꾸기, 지금 ${PACK_COLORS[group.color].name}`}
            className={icon}
          >
            <span
              aria-hidden
              className="size-3.5 rounded-full border border-mauve"
              style={{ background: `light-dark(${PACK_COLORS[group.color].light.block}, ${PACK_COLORS[group.color].dark.block})` }}
            />
          </button>
        </>
      )}
      {group && nav.pack === null && mates.length > 1 && (
        <span role="group" aria-label="상자 번호" className="ml-1 flex flex-none gap-0.5 rounded-md border border-line bg-raise p-0.5">
          {mates.map(({ no }) => (
            <button
              key={no}
              type="button"
              aria-pressed={no === nav.no}
              aria-label={`${no}번 상자`}
              onClick={() => onNav({ ...nav, no })}
              className={cn('h-7 min-w-7 rounded px-1.5 hover:bg-hover', no === nav.no ? 'bg-selected font-semibold text-accent-text' : 'text-sub')}
            >
              {no}
            </button>
          ))}
        </span>
      )}
      {nav.pack !== null && (
        <>
          {slash}
          <span className="truncate px-2 font-semibold">{nav.pack}</span>
          <span className="flex-none text-sub">문서 {found === null ? docs : `${found} / ${docs}`}</span>
          <button type="button" onClick={() => onExplore(nav.pack!)} className={cn(button, 'ml-3')}>
            이어진 문서 보기
          </button>
          <button
            type="button"
            aria-pressed={!showAll}
            title="켜면 이 카드팩이 대표인 문서만 남습니다"
            onClick={onToggleShowAll}
            className={cn(button, 'ml-1', showAll ? 'text-sub' : 'bg-selected text-accent-text')}
          >
            대표 문서만
          </button>
        </>
      )}
    </nav>
  )
}

