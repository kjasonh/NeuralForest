import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { Box, BOX_WIDTH, boxHeight, type BoxLook } from '@/components/packs/Box'
import { CardFace, cardLabel, frameStyle, type CardLook } from '@/components/Card'
import type { Doc } from '@/lib/documents/types'
import { CARD } from '@/lib/packs/card'
import { cardKey, MAX_LOOSE } from '@/lib/packs/layout'
import { starsOf, type PackBox } from '@/lib/packs/shelf'
import { cn } from '@/lib/utils'

const COLUMN = 405
const EDGE = 12
/** 상자 위의 빈 자리 */
const HEAD = 34
const BOARD = 14
/** 팩에 없는 문서의 카드 크기 */
const SMALL = 0.36
/** 마우스를 올렸을 때 밝게 남길, 이어진 큰 팩의 수 */
const MAX_LINKED = 4

export const pressKeys = (run: () => void) => (event: KeyboardEvent) => {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  run()
}

interface Props {
  boxes: PackBox[]
  lookOf: (box: PackBox) => BoxLook
  /** 큰 팩끼리 함께 든 문서 수 */
  ties: ReadonlyMap<string, ReadonlyMap<string, number>>
  loose: Doc[]
  looks: ReadonlyMap<string, CardLook>
  matched: ReadonlySet<string> | null
  width: number
  /** 돌아왔을 때 보던 곳 */
  scroll: RefObject<number>
  onScrolled: (scrolled: boolean) => void
  onOpenBox: (box: PackBox) => void
  onOpenLoose: () => void
  onOpen: (key: string) => void
}

/** 모든 상자를 놓은 진열대입니다. */
export function Shelf({ boxes, lookOf, ties, loose, looks, matched, width, scroll, onScrolled, onOpenBox, onOpenLoose, onOpen }: Props) {
  const world = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<string | null>(null)
  const columns = width >= 1560 ? 4 : width >= 760 ? 3 : 2

  const wide = columns * COLUMN + EDGE * 2
  const rows = useMemo(() => {
    const rows: { boxes: PackBox[]; height: number }[] = []
    for (let i = 0; i < boxes.length; i += columns) {
      const row = boxes.slice(i, i + columns)
      rows.push({ boxes: row, height: HEAD + Math.max(...row.map((b) => boxHeight(b.tags.length))) + BOARD })
    }
    return rows
  }, [boxes, columns])

  useLayoutEffect(() => {
    if (world.current) world.current.scrollTop = scroll.current
  }, [scroll])

  // 이어진 큰 팩은 마우스나 초점이 있을 때만 드러냅니다.
  const from = boxes.find((b) => b.id === hover)
  const stars = useMemo(() => starsOf(ties, new Set(boxes.map((b) => b.group.id)).size), [ties, boxes])
  const linked = new Map(from && [...(ties.get(from.group.id) ?? [])].sort((a, b) => b[1] - a[1]).slice(0, MAX_LINKED))

  const shown = loose.length > MAX_LOOSE ? loose.slice(0, MAX_LOOSE - 1) : loose
  const cardSize = { width: CARD.width * SMALL, height: CARD.height * SMALL }
  const enter = useCallback((id: string) => setHover(id), [])
  const leave = useCallback(() => setHover(null), [])

  return (
    <div
      ref={world}
      data-world
      onScroll={(event) => {
        scroll.current = event.currentTarget.scrollTop
        onScrolled(scroll.current > 0)
      }}
      className="thin-scroll absolute inset-0 overflow-x-hidden overflow-y-auto pt-9"
    >
      <div className="mx-auto" style={{ maxWidth: wide * 1.25 }}>
        {rows.map((row, r) => (
          <svg
            key={r}
            role="group"
            aria-label={`진열대 ${r + 1}번째 줄`}
            viewBox={`0 0 ${wide} ${row.height}`}
            className="relative block w-full [content-visibility:auto]"
            style={{ aspectRatio: `${wide} / ${row.height}` }}
          >
            <rect x="24" y={row.height - BOARD} width={wide - 48} height="9" rx="3" fill="var(--line)" />
            <rect x="34" y={row.height - BOARD + 9} width={wide - 68} height="5" fill="var(--text)" opacity=".05" />
            {row.boxes.map((box, i) => (
              <ShelfBox
                key={box.id}
                box={box}
                look={lookOf(box)}
                x={EDGE + COLUMN * (i + 0.5)}
                y={row.height - BOARD}
                stars={box.no === 1 ? (stars.get(box.group.id) ?? 0) : 0}
                shared={linked.get(box.group.id) ?? null}
                dim={linked.size > 0 && box.group.id !== from!.group.id && !linked.has(box.group.id)}
                onEnter={enter}
                onLeave={leave}
                onOpen={onOpenBox}
              />
            ))}
          </svg>
        ))}
      </div>
      {loose.length > 0 && (
        <section aria-label="팩에 없는 문서" className="px-6 pt-9 pb-14 text-center">
          <h2 className="text-[13px] text-sub">팩에 없는 문서 {loose.length}</h2>
          <div className="mt-4 flex flex-wrap justify-center gap-4">
            {shown.map((doc) => {
              const look = looks.get(doc.id)!
              const key = cardKey(doc.id, '')
              return (
                <button
                  key={doc.id}
                  type="button"
                  data-k={key}
                  aria-label={cardLabel(look)}
                  onClick={() => onOpen(key)}
                  className={cn('group relative rounded-md text-left', matched && !matched.has(doc.id) && 'opacity-25')}
                  style={cardSize}
                >
                  <span
                    className="card-lift absolute top-0 left-0 block h-[400px] w-[232px] origin-top-left overflow-hidden rounded-[8px] text-text shadow-[var(--card-shadow)]"
                    style={{ ...frameStyle(look.tier), scale: SMALL }}
                  >
                    <CardFace {...look} here="" />
                  </span>
                </button>
              )
            })}
            {shown.length < loose.length && (
              <button
                type="button"
                data-k="m"
                aria-label={`팩에 없는 문서 ${loose.length}개 모두 보기`}
                onClick={onOpenLoose}
                className="rounded-md border-2 border-line bg-raise text-lg font-semibold text-sub hover:bg-hover"
                style={cardSize}
              >
                +{loose.length - shown.length}
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  )
}

interface ShelfBoxProps {
  box: PackBox
  look: BoxLook
  x: number
  y: number
  /** 붙일 별의 수 */
  stars: number
  /** 마우스를 올린 상자와 함께 든 문서 수 */
  shared: number | null
  dim: boolean
  onEnter: (id: string) => void
  onLeave: () => void
  onOpen: (box: PackBox) => void
}

const ShelfBox = memo(function ShelfBox({ box, look, x, y, stars, shared, dim, onEnter, onLeave, onOpen }: ShelfBoxProps) {
  const height = boxHeight(look.covers.length)
  const open = () => onOpen(box)
  return (
    <g
      role="button"
      tabIndex={0}
      data-k={`b:${box.id}`}
      aria-label={`상자 ${look.name}${look.of > 1 ? ` ${look.no}번` : ''} 열기, 카드팩 ${look.covers.length}개, 문서 ${look.docs}개${stars > 0 ? `, 별 ${stars}개` : ''}`}
      transform={`translate(${x} ${y})`}
      className="pack-unit"
      opacity={dim ? 0.32 : 1}
      onPointerEnter={() => onEnter(box.id)}
      onPointerLeave={onLeave}
      onFocus={(event) => event.currentTarget.matches(':focus-visible') && onEnter(box.id)}
      onBlur={onLeave}
      onClick={open}
      onKeyDown={pressKeys(open)}
    >
      <rect className="pack-ring" x={-BOX_WIDTH / 2 - 3} y={-height - 4} width={BOX_WIDTH + 6} height={height + 4} rx="10" fill="transparent" />
      <Box {...look} note={shared === null ? undefined : `겹치는 문서 ${shared}개`} />
      {Array.from({ length: stars }, (_, i) => (
        <use key={i} href="#star-sticker" x={-144 + i * 30} y={-height - 2} />
      ))}
    </g>
  )
})
