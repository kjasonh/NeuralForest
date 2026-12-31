import { describe, expect, it } from 'vitest'
import type { Tag } from '@/lib/documents/types'
import { CARD, chipsOf, excerptBlocks, FACE, PANEL, PAPER, pictureSpot, RIM, WINDOW } from './card'

const tags = (...names: string[]): Tag[] => names.map((name) => ({ name, source: 'ai' }))

describe('카드의 태그 (CP-06)', () => {
  it('대표 팩, 지금 연 팩, 나머지 순서로 놓는다', () => {
    expect(chipsOf(tags('가', '나', '다'), '다', '나')).toEqual([
      { name: '다', look: 'home' },
      { name: '나', look: 'ai' },
      { name: '가', look: 'ai' },
    ])
  })

  it('다섯 개여서 넘치면 남은 수를 적고, 긴 태그도 하나는 보여 준다', () => {
    const chips = chipsOf(tags('인지심리', '실험설계', '통계학개론', '설문조사', '논문작성'), '인지심리', undefined)
    expect(chips.at(-1)).toEqual({ name: `+${5 - (chips.length - 1)}`, look: 'none' })
    expect(chipsOf(tags('가'.repeat(20)), undefined, undefined)).toHaveLength(1)
  })
})

describe('카드의 본문', () => {
  it('표시를 떼고 소제목, 목록, 글로 나눈다', () => {
    const source = '# 제목\n\n첫 **문장**이\n이어진다.\n\n## 순서\n1. 하나\n2. [둘](https://example.com)\n---\n끝'
    expect(excerptBlocks(source, '제목')).toEqual([
      { kind: 'text', text: '첫 문장이 이어진다.' },
      { kind: 'heading', text: '순서' },
      { kind: 'item', text: '하나' },
      { kind: 'item', text: '둘' },
      { kind: 'text', text: '끝' },
    ])
  })
})

describe('카드의 칸', () => {
  it('제목 판, 내용 칸, 설명 판이 겹치지 않고 카드를 채운다', () => {
    const gap = 6
    expect(PANEL.left).toBeGreaterThan(RIM)
    expect(PANEL.left + PANEL.top + gap).toBe(WINDOW.top)
    expect(WINDOW.top + WINDOW.height + gap + PANEL.low + PANEL.left).toBe(CARD.height)
    expect(2 * PANEL.left + PANEL.width).toBe(CARD.width)
    expect([FACE.left, FACE.top, FACE.width]).toEqual([PANEL.left, PANEL.left, PANEL.width])
    expect(FACE.height).toBe(CARD.height - 2 * PANEL.left)
  })

  it('종이는 두 판 밑으로 조금만 들어가고 띠에는 닿지 않는다', () => {
    const tuck = 3
    expect([PAPER.left, PAPER.width]).toEqual([PANEL.left, PANEL.width])
    expect(PAPER.top).toBe(PANEL.left + PANEL.top - tuck)
    expect(PAPER.top + PAPER.height).toBe(CARD.height - PANEL.left - PANEL.low + tuck)
  })

  it('세로 쪽은 카드 폭을 채우고, 가로 쪽은 잘리지 않고 두 판 사이에 놓인다', () => {
    const tall = pictureSpot(1.414)
    expect(tall.left + tall.width).toBeGreaterThanOrEqual(FACE.width)
    const wide = pictureSpot(0.5625)
    expect([wide.left, wide.width]).toEqual([0, FACE.width])
    const above = FACE.top + wide.top - WINDOW.top
    expect(above).toBeGreaterThan(0)
    expect(above * 2 + wide.width * 0.5625).toBeCloseTo(WINDOW.height)
  })
})
