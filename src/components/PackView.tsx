import { useCallback, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react'
import type { CardLook } from '@/components/Card'
import type { Origin } from '@/components/DocumentSheet'
import { NAME_SIZE, nameRoom, type BoxLook } from '@/components/packs/Box'
import { OpenBox } from '@/components/packs/OpenBox'
import { OpenPack } from '@/components/packs/OpenPack'
import { PackDefs, type CoverLook } from '@/components/packs/PackArt'
import { Shelf } from '@/components/packs/Shelf'
import { Trail } from '@/components/packs/Trail'
import { CARD } from '@/lib/packs/card'
import { boxAt, cardsIn, isTop, parentOf, TOP, type Nav } from '@/lib/packs/layout'
import type { PackModel } from '@/lib/packs/rules'
import { boxName, groupTies, type PackBox } from '@/lib/packs/shelf'

/** 문서가 커지고 돌아올 자리를 알려 줍니다. */
export interface PackViewHandle {
  originOf: (key: string) => Origin | null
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
  onExplore: (tag: string) => void
}

/** 진열대에서 상자를, 상자에서 카드팩을, 카드팩에서 문서를 엽니다. */
export function PackView({ ref, model, looks, matched, nav, onNav, showAll, onToggleShowAll, openKey, onOpen, onRename, onRecolor, onExplore }: Props) {
  const root = useRef<HTMLElement>(null)
  const shelfScroll = useRef(0)
  const hidden = useRef<HTMLElement | null>(null)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const [scrolled, setScrolled] = useState(false)
  /** 방금 눌러서 뜯은 카드팩 */
  const [torn, setTorn] = useState<string | null>(null)

  useLayoutEffect(() => {
    const element = root.current!
    const read = () => setSize({ width: element.clientWidth, height: element.clientHeight })
    read()
    const observer = new ResizeObserver(read)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const boxLooks = useMemo(() => {
    const count = (tag: string) => model.packs.get(tag)!.length
    return new Map(
      model.boxes.map((box): [string, BoxLook] => {
        const trees = new Map(box.group.covers.map((c) => [c.tag, c.tree]))
        const covers = box.tags.map((tag): CoverLook => {
          const docs = model.packs.get(tag)!
          const found = matched && docs.filter((d) => matched.has(d.id)).length
          return { tag, tree: trees.get(tag)!, docs: docs.length, color: box.group.color, found }
        })
        return [
          box.id,
          {
            color: box.group.color,
            name: boxName(box, count, nameRoom(box.of) / NAME_SIZE),
            no: box.no,
            of: box.of,
            docs: new Set(box.tags.flatMap((tag) => model.packs.get(tag)!.map((d) => d.id))).size,
            covers,
          },
        ]
      }),
    )
  }, [model, matched])
  const lookOf = useCallback((box: PackBox) => boxLooks.get(box.id)!, [boxLooks])
  const ties = useMemo(() => groupTies(model.packs, model.groupOf), [model])

  const box = boxAt(nav, model)
  const look = box && boxLooks.get(box.id)
  const noPacks = model.groups.length === 0
  const cards = useMemo(() => {
    if (nav.pack === null) return nav.loose || noPacks ? model.loose : null
    // 등급이 높은 카드부터 놓습니다. 등급이 같으면 최근에 넣은 문서가 먼저입니다.
    return [...cardsIn(model, nav.pack, showAll)].sort((a, b) => looks.get(a.id)!.tier - looks.get(b.id)!.tier)
  }, [model, nav.pack, nav.loose, noPacks, showAll, looks])

  // 단계를 옮기면 초점도 함께 옮깁니다. 돌아가면 열었던 것에 둡니다.
  const place = `${nav.big}|${nav.no}|${nav.pack}|${nav.loose}`
  const last = useRef({ place, nav })
  useLayoutEffect(() => {
    const before = last.current
    last.current = { place, nav }
    if (before.place === place || !root.current) return
    setScrolled(false)
    const { activeElement } = document
    if (openKey !== null || (activeElement !== document.body && !root.current.contains(activeElement))) return
    if (activeElement?.closest('[role=group][aria-label="상자 번호"]')) return
    const back = isTop(nav)
      ? before.nav.loose
        ? 'm'
        : `b:${before.nav.big}:${before.nav.no}`
      : nav.pack === null && before.nav.pack !== null
        ? `h:${before.nav.pack}`
        : null
    const target = (back && find(root.current, back)) || root.current.querySelector<HTMLElement>('[data-back]')
    target?.focus({ preventScroll: true })
  }, [place, nav, openKey])

  useImperativeHandle(
    ref,
    () => ({
      originOf(key) {
        const card = root.current && find(root.current, key)
        if (!card) return null
        const stage = root.current!.getBoundingClientRect()
        const at = card.getBoundingClientRect()
        return { x: at.x + at.width / 2 - stage.x, y: at.y + at.height / 2 - stage.y, s: at.width / CARD.width }
      },
      // 초점을 돌려받아야 하므로 자리는 남기고 비치게만 합니다.
      hide(key) {
        const card = key === null || !root.current ? null : find(root.current, key)
        if (hidden.current === card) return
        if (hidden.current) hidden.current.style.opacity = ''
        if (card) card.style.opacity = '0'
        hidden.current = card
      },
      focus: (key) => (root.current ? find(root.current, key) : null)?.focus({ preventScroll: true }),
    }),
    [],
  )

  const tornLook = torn !== null && torn === nav.pack ? (look?.covers.find((c) => c.tag === torn) ?? null) : null

  return (
    <main
      ref={root}
      aria-label="카드팩"
      className="absolute inset-0 isolate overflow-hidden bg-bg select-none"
      onClick={(event) => {
        // 빈 곳을 누르면 한 단계 돌아갑니다.
        const target = event.target as Element
        if (!isTop(nav) && target.closest('[data-world]') && !target.closest('[role=button], button')) onNav(parentOf(nav))
      }}
    >
      <PackDefs />
      {size && size.width > 0 && (
        cards ? (
          <OpenPack
            key={nav.pack ?? ''}
            tag={nav.pack ?? ''}
            docs={cards}
            looks={looks}
            matched={matched}
            size={size}
            torn={tornLook}
            openKey={openKey}
            onOpen={onOpen}
            onScrolled={setScrolled}
          >
            {nav.pack === null && noPacks && (
              <p className="absolute inset-x-0 top-6 px-6 text-center text-[13px] text-sub">
                아직 팩이 없습니다. 태그가 겹치는 문서가 2개 모이면 팩이 됩니다
              </p>
            )}
          </OpenPack>
        ) : look && box ? (
          <OpenBox
            key={box.id}
            look={look}
            onOpenPack={(tag) => {
              setTorn(tag)
              onNav({ big: box.group.id, no: box.no, pack: tag, loose: false })
            }}
          />
        ) : (
          <Shelf
            boxes={model.boxes}
            lookOf={lookOf}
            ties={ties}
            loose={model.loose}
            looks={looks}
            matched={matched}
            width={size.width}
            scroll={shelfScroll}
            onScrolled={setScrolled}
            onOpenBox={(to) => {
              setTorn(null)
              onNav({ big: to.group.id, no: to.no, pack: null, loose: false })
            }}
            onOpenLoose={() => onNav({ ...TOP, loose: true })}
            onOpen={onOpen}
          />
        )
      )}
      <Trail
        model={model}
        nav={nav}
        name={look?.name ?? ''}
        docs={cards?.length ?? 0}
        found={cards && matched ? cards.filter((d) => matched.has(d.id)).length : null}
        raised={scrolled}
        showAll={showAll}
        onNav={onNav}
        onRename={onRename}
        onRecolor={onRecolor}
        onToggleShowAll={onToggleShowAll}
        onExplore={onExplore}
      />
    </main>
  )
}

function find(root: HTMLElement, key: string): HTMLElement | null {
  // 태그 이름에 따옴표가 있을 수 있어 선택자로 찾지 않습니다.
  return [...root.querySelectorAll<HTMLElement>('[data-k]')].find((element) => element.dataset.k === key) ?? null
}
