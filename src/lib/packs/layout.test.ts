import { describe, expect, it } from 'vitest'
import data from '@/lib/documents/sample-data.json'
import type { Doc } from '@/lib/documents/types'
import { CARD } from './card'
import { cardGrid, cardsIn, isTop, navTo, parentOf, resolveNav, splitKey, TOP } from './layout'
import { bigPacks, buildPackModel } from './rules'

const doc = (id: string, ...names: string[]) =>
  ({ id, home: null, tags: names.map((name) => ({ name, source: 'ai' })) }) as unknown as Doc
const samples = data.map((d) => doc(d.id, ...d.tags))
function modelOf(docs: Doc[]) {
  let n = 0
  return buildPackModel(docs, bigPacks(docs, [], () => `g${n++}`).map((g) => ({ ...g, name: null, color: 0, covers: [] })))
}
const model = modelOf(samples)
/** 카드팩 30개가 모두 이어진 보관함 */
const wide = modelOf(Array.from({ length: 60 }, (_, i) => doc(`d${i}`, '큰주제', `주제${i % 29}`)))

describe('카드팩 보기의 단계', () => {
  it('카드팩이 12개를 넘으면 번호를 붙여 상자를 나누고, 빠지거나 겹치는 팩이 없다', () => {
    expect(wide.boxes.map((b) => [b.no, b.of, b.tags.length])).toEqual([[1, 3, 12], [2, 3, 12], [3, 3, 6]])
    expect(wide.boxes.flatMap((b) => b.tags).sort()).toEqual([...wide.packs.keys()].sort())
  })

  it('문서를 목록에서 열면 대표 팩이 든 상자로 간다', () => {
    for (const { id } of samples) {
      const nav = navTo(wide.homes.has(id) ? wide : model, id)
      const home = model.homes.get(id)
      if (!home) expect(isTop(nav)).toBe(true)
      else expect(model.boxes.find((b) => b.group.id === nav.big && b.no === nav.no)!.tags).toContain(nav.pack)
    }
    const last = wide.boxes[2].tags[0]
    expect(resolveNav({ ...TOP, pack: last }, wide)).toMatchObject({ no: 3, pack: last })
  })

  it('사라진 팩이나 상자를 열어 두지 않는다', () => {
    const { group } = wide.boxes[0]
    expect(resolveNav({ big: group.id, no: 9, pack: null, loose: false }, wide)).toMatchObject({ no: 3, pack: null })
    expect(resolveNav({ big: group.id, no: 2, pack: '없는 팩', loose: false }, wide)).toMatchObject({ no: 2, pack: null })
    expect(resolveNav({ big: '없는 큰 팩', no: 1, pack: null, loose: false }, wide)).toEqual(TOP)
  })

  it('한 단계씩 돌아간다', () => {
    const nav = resolveNav({ ...TOP, pack: wide.boxes[1].tags[0] }, wide)
    expect(parentOf(nav)).toEqual({ ...nav, pack: null })
    expect(parentOf(parentOf(nav))).toEqual(TOP)
  })

  it('대표 문서만 보면 그 팩이 대표인 문서만 남는다', () => {
    const own = cardsIn(model, '통계', false)
    expect(own.length).toBeLessThan(cardsIn(model, '통계', true).length)
    expect(own.every((d) => model.homes.get(d.id)!.name === '통계')).toBe(true)
  })

  it('태그 이름에 |가 있어도 카드의 자리를 읽는다', () => {
    expect(splitKey('c:doc-1|가|나')).toEqual({ docId: 'doc-1', tag: '가|나' })
  })
})

describe('카드가 놓이는 자리', () => {
  it('몇 장이든 옆으로 넘치거나 겹치지 않는다', () => {
    for (const width of [560, 860, 1152, 1900]) {
      for (const count of [1, 2, 4, 5, 7, 13, 40, 300]) {
        const { spots, scale, height } = cardGrid(count, width, 800)
        const w = CARD.width * scale
        const h = CARD.height * scale
        expect(spots).toHaveLength(count)
        for (const { x, y } of spots) {
          expect(x).toBeGreaterThan(0)
          expect(x + w).toBeLessThan(width)
          expect(y + h).toBeLessThan(height)
        }
        for (const [i, a] of spots.slice(0, 40).entries()) {
          for (const b of spots.slice(i + 1, 40)) expect(Math.abs(a.x - b.x) >= w || Math.abs(a.y - b.y) >= h).toBe(true)
        }
      }
    }
  })
})
