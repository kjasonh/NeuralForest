import { describe, expect, it } from 'vitest'
import type { Tag } from '@/lib/documents/types'
import { chipsOf, excerptBlocks } from './card'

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
