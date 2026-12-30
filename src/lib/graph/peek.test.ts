import { expect, it } from 'vitest'
import { CARD } from '@/lib/packs/card'
import { placePeek } from './peek'

const size = { width: 1152, height: 824 }

it('뜨는 카드는 어느 점에서나 화면 안에 있고 그 점을 가리지 않는다', () => {
  for (const x of [20, 300, 576, 900, 1132]) {
    for (const y of [20, 200, 412, 700, 804]) {
      const card = placePeek({ x, y }, [], size)
      expect(card.x).toBeGreaterThanOrEqual(8)
      expect(card.y).toBeGreaterThanOrEqual(8)
      expect(card.x + CARD.width * card.s).toBeLessThanOrEqual(size.width - 8)
      expect(card.y + CARD.height * card.s).toBeLessThanOrEqual(size.height - 8)
      const inside =
        x > card.x && x < card.x + CARD.width * card.s && y > card.y && y < card.y + CARD.height * card.s
      expect(inside).toBe(false)
    }
  }
})

it('이어진 점이 있는 쪽을 피한다', () => {
  const right = { x: 700, y: 412, related: true }
  expect(placePeek({ x: 576, y: 412 }, [right], size).x).toBeLessThan(576)
})
