import { CARD } from '@/lib/packs/card'
import type { Point } from './types'

const SCALE = 0.86
const EDGE = 8
/** 점에서 떨어지는 거리 */
const GAP = 26

export interface Peek extends Point {
  s: number
  /** 카드가 나오기 시작하는 점의 자리(카드 안의 좌표) */
  from: string
}

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), Math.max(low, high))

/**
 * 뜨는 카드의 왼쪽 위 자리입니다. 여덟 곳 가운데 화면을 벗어나지 않고,
 * 이어진 점과 그 이름을 되도록 가리지 않는 곳을 고릅니다. (디자인 명세서 8장)
 */
export function placePeek(
  at: Point,
  others: (Point & { related: boolean })[],
  size: { width: number; height: number },
  radius = 0,
): Peek {
  const s = Math.min(SCALE, (size.height - 40) / CARD.height)
  const w = CARD.width * s
  const h = CARD.height * s
  const gap = Math.max(GAP, radius + 12)
  const right = at.x + gap
  const left = at.x - gap - w
  const spots = [
    [right, at.y - h / 2],
    [left, at.y - h / 2],
    [right, at.y - 40],
    [left, at.y - 40],
    [right, at.y - h + 40],
    [left, at.y - h + 40],
    [at.x - w / 2, at.y - gap - h],
    [at.x - w / 2, at.y + gap],
  ].map(([x, y], i) => {
    const px = i < 6 ? x : clamp(x, 12, size.width - w - 12)
    const py = i < 6 ? clamp(y, 12, size.height - h - 12) : y
    const outside = px < EDGE || py < EDGE || px + w > size.width - EDGE || py + h > size.height - EDGE
    const covered = others.reduce(
      (sum, p) =>
        p.x + 66 > px && p.x - 66 < px + w && p.y + 36 > py && p.y - 14 < py + h ? sum + (p.related ? 4 : 1) : sum,
      0,
    )
    return { x: px, y: py, cost: (outside ? 100 : 0) + covered + i * 0.1 }
  })
  const { x, y } = spots.reduce((best, spot) => (spot.cost < best.cost ? spot : best))
  return { x, y, s, from: `${clamp((at.x - x) / s, 0, CARD.width)}px ${clamp((at.y - y) / s, 0, CARD.height)}px` }
}
