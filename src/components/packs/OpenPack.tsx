import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CardFace, cardLabel, frameStyle, type CardLook } from '@/components/Card'
import { TornCover, type CoverLook } from '@/components/packs/PackArt'
import { tornAt } from '@/components/packs/OpenBox'
import type { Doc } from '@/lib/documents/types'
import { CARD } from '@/lib/packs/card'
import { cardGrid, cardKey } from '@/lib/packs/layout'
import { EASE, isCalm } from '@/lib/packs/motion'
import { cn } from '@/lib/utils'

/** 스크롤할 때 이만큼 움직일 때만 그릴 줄을 다시 고릅니다. */
const SCROLL_STEP = 160
/** 차례로 나오는 카드의 수. 그 뒤는 함께 나옵니다. */
const MAX_WAIT = 14

interface Props {
  /** 빈 글자면 팩에 없는 문서입니다. */
  tag: string
  docs: Doc[]
  looks: ReadonlyMap<string, CardLook>
  matched: ReadonlySet<string> | null
  size: { width: number; height: number }
  /** 방금 뜯은 팩. 카드가 여기서 나옵니다. */
  torn: CoverLook | null
  /** 화면 밖이어도 꼭 그릴 카드 */
  openKey: string | null
  onOpen: (key: string) => void
  onScrolled: (scrolled: boolean) => void
  children?: ReactNode
}

/** 카드팩을 열어 문서 카드를 펼친 화면입니다. */
export function OpenPack({ tag, docs, looks, matched, size, torn, openKey, onOpen, onScrolled, children }: Props) {
  const { width, height } = size
  const world = useRef<HTMLDivElement>(null)
  const wrapper = useRef<SVGGElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [leaving, setLeaving] = useState(torn)
  const grid = useMemo(() => cardGrid(docs.length, width, height), [docs.length, width, height])
  const w = CARD.width * grid.scale
  const h = CARD.height * grid.scale

  // 처음 나타날 때 한 번만 움직입니다.
  useLayoutEffect(() => {
    const element = world.current!
    if (isCalm() || openKey !== null) {
      setLeaving(null)
      return
    }
    const from = tornAt(width, height)
    const cards = [...element.querySelectorAll<HTMLElement>('[data-k]')]
    cards.forEach((card, i) => {
      const { x, y } = grid.spots[Number(card.dataset.i)]
      const frames = torn
        ? [
            { translate: `${from.x - x - w / 2}px ${from.y - y - h / 2}px`, scale: String((from.width * 0.92) / w), opacity: 1 },
            { translate: '0 0', scale: '1', opacity: 1 },
          ]
        : [{ opacity: 0 }, { opacity: 1 }]
      card.animate(frames, { duration: torn ? 460 : 220, delay: torn ? Math.min(i, MAX_WAIT) * 10 : 0, easing: EASE, fill: 'backwards' })
    })
    const pack = wrapper.current
    if (!pack || !torn) return
    const at = (top: number) => `translate(${from.x - from.width / 2}px, ${from.y - (from.width * 1.95) / 2 + top}px) scale(${from.width / 74})`
    const going = pack.animate(
      [
        { transform: at(0), opacity: 1 },
        { transform: at(46), opacity: 0 },
      ],
      { duration: 200, easing: 'ease-out', fill: 'both' },
    )
    going.onfinish = () => setLeaving(null)
    return () => going.cancel()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 목록에서 연 문서의 카드가 화면 밖이면 그 자리로 옮깁니다.
  useLayoutEffect(() => {
    const element = world.current
    const at = openKey === null ? -1 : docs.findIndex((d) => cardKey(d.id, tag) === openKey)
    if (!element || at < 0) return
    const middle = grid.spots[at].y + h / 2
    if (middle < element.scrollTop + 60 || middle > element.scrollTop + height - 60) element.scrollTop = middle - height / 2
  }, [openKey, docs, tag, grid, h, height])

  return (
    <div
      ref={world}
      data-world
      onScroll={(event) => {
        const top = event.currentTarget.scrollTop
        onScrolled(top > 0)
        setScrollTop(Math.floor(top / SCROLL_STEP) * SCROLL_STEP)
      }}
      className={cn('thin-scroll absolute inset-0 overflow-x-hidden', grid.height > height + 1 ? 'overflow-y-auto' : 'overflow-y-hidden')}
    >
      <div className="relative overflow-hidden" style={{ height: grid.height }}>
        {children}
        {docs.map((doc, i) => {
          const { x, y } = grid.spots[i]
          const key = cardKey(doc.id, tag)
          // 보이는 줄과 위아래 한 줄만 그립니다.
          if ((y + 2 * h < scrollTop || y - h > scrollTop + height + SCROLL_STEP) && key !== openKey) return null
          const look = looks.get(doc.id)!
          return (
            <button
              key={key}
              type="button"
              data-k={key}
              data-i={i}
              aria-label={cardLabel(look)}
              onClick={() => onOpen(key)}
              className={cn('group absolute rounded-[8px] text-left', matched && !matched.has(doc.id) && 'opacity-15')}
              style={{ left: x, top: y, width: w, height: h }}
            >
              <span
                className="card-lift absolute top-0 left-0 block h-[400px] w-[232px] origin-top-left overflow-hidden rounded-[8px] text-text shadow-[var(--card-shadow)] [contain:strict]"
                style={{ ...frameStyle(look.tier), scale: grid.scale }}
              >
                <CardFace {...look} here={tag} />
              </span>
            </button>
          )
        })}
      </div>
      {leaving && (
        <svg aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible">
          <g ref={wrapper}>
            <TornCover look={leaving} part="main" />
          </g>
        </svg>
      )}
    </div>
  )
}
