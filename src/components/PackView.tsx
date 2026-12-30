import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
  type Ref,
  type SyntheticEvent,
} from 'react'
import { ChevronLeft, Pencil } from 'lucide-react'
import { CardFace, cardLabel, frameStyle, type CardLook } from '@/components/Card'
import type { Doc } from '@/lib/documents/types'
import {
  arrange,
  cardKey,
  cardsIn,
  countDocs,
  isTop,
  parentOf,
  placeAll,
  TOP,
  type Layout,
  type Nav,
} from '@/lib/packs/layout'
import { PackMotion } from '@/lib/packs/motion'
import { PACK_COLORS, type PackColor } from '@/lib/packs/palette'
import { packName, type PackModel } from '@/lib/packs/rules'
import { cn } from '@/lib/utils'

/** 문서가 커지고 돌아올 자리를 알려 줍니다. */
export interface PackViewHandle {
  originOf: (key: string) => { x: number; y: number; s: number } | null
  hide: (key: string | null) => void
  focus: (key: string) => void
}

interface Props {
  ref: Ref<PackViewHandle>
  model: PackModel
  looks: ReadonlyMap<string, CardLook>
  matched: ReadonlySet<string> | null
  nav: Nav
  onNav: (nav: Nav) => void
  showAll: boolean
  onToggleShowAll: () => void
  /** 열린 카드 */
  openKey: string | null
  onOpen: (key: string) => void
  onRename: (packId: string, name: string) => void
  onRecolor: (packId: string) => void
}

const tint = (color: PackColor, part: 'block' | 'bed' | 'line') => `light-dark(${color.light[part]}, ${color.dark[part]})`
/** 스크롤할 때 이만큼 움직일 때만 그릴 줄을 다시 고릅니다. */
const SCROLL_STEP = 160
const visibleKeys = (layout: Layout) => new Set([...layout.targets].filter(([, t]) => t.o > 0).map(([key]) => key))
const keyOf = (event: SyntheticEvent) => (event.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k ?? null

export function PackView({
  ref,
  model,
  looks,
  matched,
  nav,
  onNav,
  showAll,
  onToggleShowAll,
  openKey,
  onOpen,
  onRename,
  onRecolor,
}: Props) {
  const root = useRef<HTMLElement>(null)
  const world = useRef<HTMLDivElement>(null)
  const [motion] = useState(() => new PackMotion())
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [scrollTop, setScrollTop] = useState(0)

  useLayoutEffect(() => {
    const element = root.current!
    const read = () => setSize({ width: element.clientWidth, height: element.clientHeight })
    read()
    const observer = new ResizeObserver(read)
    observer.observe(element)
    return () => {
      observer.disconnect()
      motion.stop()
    }
  }, [motion])

  const arranged = useMemo(() => size && size.width > 0 && arrange(model, size.width, size.height), [model, size])
  const layout = useMemo(
    () =>
      arranged
        ? placeAll(model, arranged, {
            nav,
            hover,
            showAll,
            matched,
            docOpen: openKey !== null,
            scrollTop,
            keep: openKey,
          })
        : null,
    [arranged, model, nav, hover, showAll, matched, openKey, scrollTop],
  )

  // 사라지는 카드는 다 사라질 때까지 남겨 둡니다.
  const [shown, setShown] = useState<{ layout: Layout | null; leaving: ReadonlySet<string> }>({
    layout: null,
    leaving: new Set(),
  })
  if (layout !== shown.layout) {
    const before = shown.layout ? visibleKeys(shown.layout) : []
    setShown({ layout, leaving: new Set([...shown.leaving, ...before]) })
  }
  useEffect(() => {
    motion.onRest = () => setShown((s) => (s.leaving.size > 0 ? { ...s, leaving: new Set() } : s))
  }, [motion])

  /** 코드의 순서를 화면의 순서와 맞춥니다. 카드가 늘거나 줄어도 순서가 바뀌지 않습니다. */
  const cards = useMemo(() => {
    if (!layout) return []
    // 다른 큰 팩의 접힌 카드는 감추기만 합니다. 지우면 되돌아올 때 모두 새로 그리느라 느립니다.
    const isShown = (key: string) => layout.targets.has(key) || shown.leaving.has(key)
    const list: { key: string; doc: Doc; tag: string }[] = []
    const add = (docs: Doc[], tag: string) => {
      for (const doc of docs) {
        const key = cardKey(doc.id, tag)
        if (isShown(key)) list.push({ key, doc, tag })
      }
    }
    for (const group of model.groups) for (const tag of group.tags) add(cardsIn(model, tag, true), tag)
    add(model.loose, '')
    return list
  }, [layout, model, shown.leaving])

  const last = useRef<{ nav: Nav; known: ReadonlySet<string> } | null>(null)
  useLayoutEffect(() => {
    if (!layout || !root.current || !world.current) return
    motion.collect(root.current)
    const before = last.current
    const moved = before !== null && before.nav !== nav && JSON.stringify(before.nav) !== JSON.stringify(nav)
    if (moved && world.current.scrollTop > 0) {
      motion.shift(-world.current.scrollTop)
      world.current.scrollTop = 0
      setScrollTop(0)
    }
    motion.update(layout, { moved, openPack: nav.pack ?? (nav.loose || model.groups.length === 0 ? '' : null), known: before?.known ?? new Set() })
    last.current = { nav, known: before && before.known.size === looks.size ? before.known : new Set(looks.keys()) }
    // 단계를 옮기면 초점도 함께 옮깁니다.
    if (moved && openKey === null && root.current.contains(document.activeElement)) {
      const from = nav.pack === null && nav.big !== null ? before.nav.pack && `h:${before.nav.pack}` : isTop(nav) ? before.nav.big && `b:${before.nav.big}` : null
      const back = isTop(nav) && before.nav.loose ? 'm' : from
      const target = back ? find(root.current, back) : root.current.querySelector<HTMLElement>('[data-back]')
      target?.focus({ preventScroll: true })
    }
  }, [layout, cards, motion, nav, model, looks, openKey])

  // 목록에서 연 문서의 카드가 화면 밖이면 그 자리로 옮깁니다.
  useLayoutEffect(() => {
    const target = openKey === null ? undefined : motion.targetOf(openKey)
    const element = world.current
    if (!target || !element) return
    if (target.y < element.scrollTop + 60 || target.y > element.scrollTop + element.clientHeight - 60) {
      element.scrollTop = target.y - element.clientHeight / 2
    }
  }, [openKey, motion])

  useImperativeHandle(
    ref,
    () => ({
      originOf(key) {
        const at = motion.at(key)
        return at && { ...at, y: at.y - (world.current?.scrollTop ?? 0) }
      },
      hide: (key) => motion.hide(key),
      focus: (key) => (root.current ? find(root.current, key) : null)?.focus({ preventScroll: true }),
    }),
    [motion],
  )

  const press = (event: MouseEvent) => {
    if (event.target === event.currentTarget) {
      if (!isTop(nav)) onNav(parentOf(nav))
      return
    }
    const key = keyOf(event)
    if (!key) return
    setHover(null)
    const id = key.slice(2)
    if (key[0] === 'c') onOpen(key)
    else if (key[0] === 'b') onNav({ big: id, pack: null, loose: false })
    else if (key[0] === 'h') onNav({ big: model.groupOf.get(id)!.id, pack: id, loose: false })
    else if (key === 'm') onNav({ ...TOP, loose: true })
  }

  const isOn = (key: string) => layout?.targets.get(key)?.on ?? false
  const room = (key: string) => ({ maxWidth: layout?.targets.get(key)?.room })
  const control = (key: string) => ({ 'data-k': key, tabIndex: isOn(key) ? 0 : -1, 'aria-hidden': !isOn(key) })
  const spots = 'absolute top-0 left-0'
  const label = `${spots} pointer-events-none w-0 origin-top-left`

  return (
    <main ref={root} aria-label="카드팩" className="absolute inset-0 isolate overflow-hidden bg-bg select-none">
      <Trail raised={scrollTop > 0} model={model} nav={nav} onNav={onNav} onRename={onRename} onRecolor={onRecolor} />

      <div
        ref={world}
        data-world
        className={cn('thin-scroll absolute inset-0 isolate overflow-x-hidden will-change-transform', layout?.tall ? 'overflow-y-auto' : 'overflow-y-hidden')}
        onClick={press}
        onPointerOver={(event) => {
          const key = keyOf(event)
          setHover(key !== null && isOn(key) ? key : null)
        }}
        onPointerLeave={() => setHover(null)}
        onFocus={(event) => setHover(event.target.matches(':focus-visible') ? keyOf(event) : null)}
        onBlur={() => setHover(null)}
        onScroll={(event) => {
          const top = event.currentTarget.scrollTop
          // 모든 팩 단계는 줄이 낮아 덜 자주 다시 계산해도 됩니다.
          const step = isTop(nav) ? SCROLL_STEP * 4 : SCROLL_STEP
          setScrollTop(top > 0 && top < step ? 1 : Math.floor(top / step) * step)
        }}
      >
        <div aria-hidden className={`${spots} pointer-events-none w-px`} style={{ height: layout?.tall ?? 0 }} />
        <div className={`${spots} pointer-events-none w-full overflow-hidden`} style={{ height: layout?.tall || '100%' }}>
          {model.groups.map((group) => {
            const color = PACK_COLORS[group.color]
            return (
              <button
                key={group.id}
                type="button"
                {...control(`b:${group.id}`)}
                aria-label={`큰 팩 ${packName(group)} 열기, 카드팩 ${group.tags.length}개, 문서 ${countDocs(model, group.tags)}개`}
                className={`${spots} size-[400px] rounded-full border-[1.5px]`}
                style={{ background: tint(color, 'bed'), borderColor: hover === `b:${group.id}` ? 'var(--mauve)' : tint(color, 'line') }}
              />
            )
          })}
        </div>

        <svg aria-hidden width="10" height="10" className={`${spots} pointer-events-none z-[1] overflow-visible`}>
          {model.ties.map(({ a, b, count }) => (
            <line
              key={`${a}|${b}`}
              data-k={`l:${a}|${b}`}
              data-a={a}
              data-b={b}
              stroke="var(--mauve)"
              strokeWidth={1.3 + (Math.min(count, 5) - 1) * 2.4}
              strokeLinecap="round"
            />
          ))}
        </svg>

        {cards.map(({ key, doc, tag }) => {
          const look = looks.get(doc.id)!
          return (
            <button
              key={key}
              type="button"
              {...control(key)}
              data-tier={look.tier}
              aria-label={cardLabel(look)}
              className={`${spots} h-[344px] w-[232px] rounded-[14px] text-left`}
            >
              {/* 테두리의 그라데이션을 움직이는 버튼에 두면 매 장면 다시 해석하느라 느립니다. */}
              <span
                data-frame
                className="absolute inset-0 overflow-hidden rounded-[14px] text-text shadow-[var(--card-shadow)] [contain:strict]"
                style={frameStyle(look.tier)}
              >
                <CardFace {...look} here={tag} />
              </span>
            </button>
          )
        })}

        {model.groups.flatMap((group) => {
          // 화면에서 왼쪽에 있는 팩부터 초점이 갑니다.
          const line = (arranged && arranged.lines.get(group.id)) || group.tags
          return line.map((tag) => {
            const docs = cardsIn(model, tag, showAll)
            return (
              <button
                key={tag}
                type="button"
                {...control(`h:${tag}`)}
                aria-label={`카드팩 ${tag} 열기, 문서 ${docs.length}개`}
                className={cn(
                  `${spots} h-[344px] w-[232px] rounded-[16px] border-2 border-dashed`,
                  docs.length > 0 ? 'border-transparent' : 'border-mauve/50',
                )}
              />
            )
          })
        })}
        {[...model.packs.keys()].map((tag) => {
          const docs = cardsIn(model, tag, showAll)
          const found = matched && docs.filter((d) => matched.has(d.id)).length
          // 좁은 원에서는 이름이 잘리지 않게, 찾는 문서가 든 팩에만 수를 적습니다.
          const counted = !layout?.targets.get(`p:${tag}`)?.tight || Boolean(found)
          return (
            <div key={tag} data-k={`p:${tag}`} aria-hidden className={label}>
              <div
                className="absolute flex w-max -translate-x-1/2 items-baseline gap-[5px] text-[13px] leading-[18px] font-semibold tracking-[-0.02em]"
                style={room(`p:${tag}`)}
              >
                <span className="truncate">{tag}</span>
                {counted && (
                  <span className="flex-none text-[12px] font-medium text-faint tabular-nums">
                    {found === null ? docs.length : `${found} / ${docs.length}`}
                  </span>
                )}
              </div>
            </div>
          )
        })}
        {model.groups.map((group) => (
          <div key={group.id} data-k={`t:${group.id}`} aria-hidden className={label}>
            <div className="absolute w-max -translate-x-1/2 text-center tracking-[-0.02em]" style={room(`t:${group.id}`)}>
              <div className="truncate text-[15px] leading-[21px] font-bold">{packName(group)}</div>
              <div className="text-[12px] leading-[18px] text-faint">
                팩 {group.tags.length} · 문서 {countDocs(model, group.tags)}
              </div>
            </div>
          </div>
        ))}
        {model.loose.length > 0 && (
          <div data-k="u" className={label}>
            <div className="absolute w-max -translate-x-1/2 text-center text-[12px] leading-[18px] text-faint" style={room('u')}>
              {model.groups.length > 0
                ? `팩에 없는 문서 ${model.loose.length}`
                : '아직 팩이 없습니다. 태그가 겹치는 문서가 2개 모이면 팩이 됩니다'}
            </div>
          </div>
        )}
        {layout?.targets.has('m') && (
          <button
            type="button"
            {...control('m')}
            aria-label={`팩에 없는 문서 ${model.loose.length}개 모두 보기`}
            className={`${spots} h-[344px] w-[232px] rounded-[14px] border-[6px] border-line bg-raise text-[64px] font-semibold text-sub`}
          >
            +{model.loose.length - 7}
          </button>
        )}
      </div>

      {nav.pack === null && !nav.loose && model.ties.length > 0 && (
        <p
          data-chrome
          className="pointer-events-none absolute bottom-4 left-5 z-[90] flex items-center gap-2 rounded bg-bg/80 px-1 text-xs text-sub"
        >
          <svg width="34" height="12" aria-hidden className="text-mauve">
            <path d="M0 3h34" stroke="currentColor" strokeWidth="1.2" />
            <path d="M0 9h34" stroke="currentColor" strokeWidth="3.4" />
          </svg>
          선이 굵을수록 함께 든 문서가 많습니다
        </p>
      )}
      {model.groups.length > 0 && (
        <div data-chrome className="absolute right-4 bottom-4 z-[90] rounded-lg border border-line bg-raise p-1">
          <button
            type="button"
            aria-pressed={showAll}
            onClick={onToggleShowAll}
            className={cn('h-[30px] rounded-[5px] px-2.5 text-xs font-medium hover:bg-hover', showAll ? 'bg-selected text-accent-text' : 'text-sub')}
          >
            겹치는 카드 모두 보기
          </button>
        </div>
      )}
    </main>
  )
}

function find(root: HTMLElement, key: string): HTMLElement | null {
  // 태그 이름에 따옴표가 있을 수 있어 선택자로 찾지 않습니다.
  return [...root.querySelectorAll<HTMLElement>('[data-k]')].find((element) => element.dataset.k === key) ?? null
}

/** 지금 위치. 앞 단계를 누르면 그 단계로 갑니다. */
function Trail({
  model,
  nav,
  onNav,
  onRename,
  onRecolor,
  raised,
}: Pick<Props, 'model' | 'nav' | 'onNav' | 'onRename' | 'onRecolor'> & { raised: boolean }) {
  // 스크롤해 카드가 아래로 지나가면 글자가 읽히도록 바탕을 깝니다.
  const backing = raised && 'rounded-lg border border-line bg-raise'
  const [draft, setDraft] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const pencil = useRef<HTMLButtonElement>(null)
  const group = model.groups.find((g) => g.id === nav.big)
  const step = 'h-8 max-w-[340px] truncate rounded-md px-2 text-sub hover:bg-hover hover:text-text'
  const icon = 'grid size-8 flex-none place-items-center rounded-md text-sub hover:bg-hover hover:text-text'
  const slash = (
    <span aria-hidden className="text-faint">
      /
    </span>
  )

  // 다른 단계로 가면 이름 바꾸기를 그만둡니다.
  const place = `${nav.big}|${nav.pack}`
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
    if (group && draft !== null && draft.trim() !== packName(group)) onRename(group.id, draft)
    finish()
  }

  if (model.groups.length === 0) return null
  if (isTop(nav)) {
    return (
      <nav aria-label="지금 위치" data-chrome className={cn('absolute top-3 left-4 z-[100] text-[13px]', backing)}>
        <span className="block px-2 py-1.5 text-sub">모든 팩</span>
      </nav>
    )
  }
  return (
    <nav aria-label="지금 위치" data-chrome className={cn('absolute top-3 left-4 z-[100] flex max-w-[calc(100%-2rem)] items-center gap-0.5 text-[13px]', backing)}>
      <button type="button" data-back onClick={() => onNav(parentOf(nav))} aria-label="한 단계 위로" className={cn(icon, 'text-text')}>
        <ChevronLeft className="size-4" aria-hidden />
      </button>
      <button type="button" onClick={() => onNav(TOP)} className={cn(step, 'flex-none')}>
        모든 팩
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
            placeholder={group.tags.join(' · ')}
            className="h-8 w-[220px] rounded-md border border-mauve bg-bg px-2.5 text-text placeholder:text-faint"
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
          title={packName(group)}
          className={cn(step, nav.pack === null && 'font-semibold text-text')}
        >
          {packName(group)}
        </button>
      )}
      {group && !naming && nav.pack === null && (
        <>
          <button
            ref={pencil}
            type="button"
            onClick={() => setDraft(packName(group))}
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
              style={{ background: tint(PACK_COLORS[group.color], 'block') }}
            />
          </button>
        </>
      )}
      {nav.pack !== null && (
        <>
          {slash}
          <span className="truncate px-2 font-semibold">{nav.pack}</span>
        </>
      )}
    </nav>
  )
}

