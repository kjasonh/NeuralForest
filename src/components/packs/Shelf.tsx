import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { Box, BOX_WIDTH, boxHeight, type BoxLook } from '@/components/packs/Box'
import { CardFace, cardLabel, frameStyle, type CardLook } from '@/components/Card'
import type { Doc } from '@/lib/documents/types'
import { CARD } from '@/lib/packs/card'
import { cardKey, MAX_LOOSE } from '@/lib/packs/layout'
import type { PackBox } from '@/lib/packs/shelf'
import { cn } from '@/lib/utils'

const COLUMN = 405
const EDGE = 12
/** 상자 위의 빈 자리 */
const HEAD = 34
const BOARD = 14
/** 팩에 없는 문서의 카드 크기 */
const SMALL = 0.36
/** 마우스를 올렸을 때 이어 보여 줄 큰 팩의 수 */
const MAX_ARCS = 4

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

  const { rows, places, wide, tall } = useMemo(() => {
    const wide = columns * COLUMN + EDGE * 2
    const places = new Map<string, { x: number; y: number; row: number }>()
    const rows: { boxes: PackBox[]; height: number }[] = []
    let tall = 0
    for (let i = 0; i < boxes.length; i += columns) {
      const row = boxes.slice(i, i + columns)
      const height = HEAD + Math.max(...row.map((b) => boxHeight(b.tags.length))) + BOARD
      row.forEach((b, j) => places.set(b.id, { x: EDGE + COLUMN * (j + 0.5), y: tall + height - BOARD - 31, row: rows.length }))
      rows.push({ boxes: row, height })
      tall += height
    }
    return { rows, places, wide, tall }
  }, [boxes, columns])

  useLayoutEffect(() => {
    if (world.current) world.current.scrollTop = scroll.current
  }, [scroll])

  // 이어진 큰 팩은 마우스나 초점이 있을 때만 드러냅니다.
  const from = boxes.find((b) => b.id === hover)
  const linked = from ? [...(ties.get(from.group.id) ?? [])].sort((a, b) => b[1] - a[1]).slice(0, MAX_ARCS) : []
  const lit = from && linked.length > 0 ? new Set([from.group.id, ...linked.map(([id]) => id)]) : null
  const arcs = linked.map(([id, count]) => {
    const p = places.get(from!.id)!
    const near = boxes
      .filter((b) => b.group.id === id)
      .map((b) => places.get(b.id)!)
      .reduce((a, b) => (Math.hypot(a.x - p.x, a.y - p.y) <= Math.hypot(b.x - p.x, b.y - p.y) ? a : b))
    const bend = near.row === p.row ? 58 : 0
    const d = `M${p.x} ${p.y}Q${(p.x + near.x) / 2 + (bend ? 0 : 30)} ${(p.y + near.y) / 2 + bend} ${near.x} ${near.y}`
    return <path key={id} d={d} strokeWidth={2 + Math.min(count, 10) * 0.6} />
  })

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
      <div className="relative mx-auto" style={{ maxWidth: wide * 1.25 }}>
        <svg aria-hidden viewBox={`0 0 ${wide} ${tall}`} className="pointer-events-none absolute inset-0 w-full">
          <g fill="none" stroke="var(--tie)" strokeLinecap="round" opacity=".85">
            {arcs}
          </g>
        </svg>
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
                dim={lit !== null && !lit.has(box.group.id)}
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
  dim: boolean
  onEnter: (id: string) => void
  onLeave: () => void
  onOpen: (box: PackBox) => void
}

const ShelfBox = memo(function ShelfBox({ box, look, x, y, dim, onEnter, onLeave, onOpen }: ShelfBoxProps) {
  const height = boxHeight(look.covers.length)
  const open = () => onOpen(box)
  return (
    <g
      role="button"
      tabIndex={0}
      data-k={`b:${box.id}`}
      aria-label={`상자 ${look.name}${look.of > 1 ? ` ${look.no}번` : ''} 열기, 카드팩 ${look.covers.length}개, 문서 ${look.docs}개`}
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
      <Box {...look} />
    </g>
  )
})
