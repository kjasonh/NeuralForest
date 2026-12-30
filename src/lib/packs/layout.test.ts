import { describe, expect, it } from 'vitest'
import data from '@/lib/documents/sample-data.json'
import type { Doc } from '@/lib/documents/types'
import { arrange, cardKey, cardsIn, navTo, parentOf, placeAll, resolveNav, TOP, type Nav, type Scene } from './layout'
import { bigPacks, buildPackModel, cardPacks } from './rules'

const doc = (id: string, ...names: string[]) =>
  ({ id, home: null, tags: names.map((name) => ({ name, source: 'ai' })) }) as unknown as Doc
const samples = data.map((d) => doc(d.id, ...d.tags))
function modelOf(docs: Doc[]) {
  let n = 0
  return buildPackModel(docs, bigPacks(docs, [], () => `g${n++}`).map((g) => ({ ...g, name: null, color: 0 })))
}
const model = modelOf(samples)
const scene = (nav: Nav, more: Partial<Scene> = {}): Scene => ({
  nav, hover: null, showAll: true, matched: null, docOpen: false, scrollTop: 0, keep: null, ...more,
})
const place = (m: typeof model, nav: Nav, more?: Partial<Scene>, w = 1152, h = 824) => placeAll(m, arrange(m, w, h), scene(nav, more))
const drawn = (m: typeof model, nav: Nav, more?: Partial<Scene>) =>
  [...place(m, nav, more).targets].filter(([key, t]) => key[0] === 'c' && t.o > 0).map(([key]) => key)

const many = Array.from({ length: 300 }, (_, i) => doc(`d${i}`, '큰주제', `주제${i % 40}`))

describe('카드팩 보기의 자리', () => {
  it('모든 팩에서 원이 화면 안에 있고 서로 겹치지 않는다', () => {
    const { spots } = arrange(model, 1152, 824)
    const circles = [...spots.values()]
    for (const [i, a] of circles.entries()) {
      expect(a.x - a.radius).toBeGreaterThan(0)
      expect(a.x + a.radius).toBeLessThan(1152)
      for (const b of circles.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.radius + b.radius)
    }
  })

  it('접힌 카드팩은 7장까지만 그리고, 대표 카드를 맨 위에 둔다', () => {
    const few = modelOf(Array.from({ length: 30 }, (_, i) => doc(`d${i}`, '큰주제')))
    expect(drawn(few, TOP)).toHaveLength(7)
    const { targets } = place(model, TOP)
    const front = cardsIn(model, '통계', true)[0]
    const pack = [...targets].filter(([key]) => key.endsWith('|통계') && key[0] === 'c')
    expect(pack.sort((a, b) => b[1].z - a[1].z)[0][0]).toBe(cardKey(front.id, '통계'))
  })

  it('카드팩이 많으면 모든 팩 단계에서는 덜 그리고, 큰 팩을 열면 7장을 그린다', () => {
    const big = modelOf(many)
    const inPack = (nav: Nav) => drawn(big, nav).filter((key) => key.endsWith('|큰주제'))
    expect(inPack(TOP)).toHaveLength(3)
    expect(inPack({ ...TOP, big: big.groupOf.get('큰주제')!.id })).toHaveLength(7)
  })

  it('모든 팩 단계에서 화면에서 먼 줄의 카드는 만들지 않는다', () => {
    const wide = modelOf(Array.from({ length: 120 }, (_, i) => doc(`d${i}`, `주제${i >> 1}`)))
    const all = drawn(wide, TOP)
    expect(all.length).toBeGreaterThan(20)
    expect(all.length).toBeLessThan(60)
    expect(drawn(wide, TOP, { scrollTop: 3_000 })).not.toContain(all[0])
  })

  it('문서가 많은 카드팩은 보이는 줄과 위아래 한 줄만 그린다', () => {
    const big = modelOf(many)
    const nav = { big: big.groupOf.get('큰주제')!.id, pack: '큰주제', loose: false }
    const at = (scrollTop: number, keep: string | null = null) =>
      drawn(big, nav, { scrollTop, keep }).filter((key) => key.endsWith('|큰주제'))
    expect(at(0).length).toBeLessThanOrEqual(16)
    // 화면에 걸친 네 줄과 위아래 한 줄
    expect(at(5_000).length).toBeLessThanOrEqual(24)
    expect(at(5_000)).not.toContain(at(0)[0])
    // 목록에서 연 문서는 화면 밖이어도 자리가 있어야 커질 수 있습니다.
    const hidden = cardKey('d299', '큰주제')
    expect(at(0, hidden)).toContain(hidden)
    expect(place(big, nav).tall).toBeGreaterThan(20_000)
  })

  it('큰 팩이 많으면 줄 높이를 줄이지 않고 스크롤한다', () => {
    const wide = modelOf(Array.from({ length: 60 }, (_, i) => doc(`d${i}`, `주제${i >> 1}`)))
    expect(wide.groups).toHaveLength(30)
    expect(place(wide, TOP).tall).toBeGreaterThan(2_200)
  })

  it('팩에 없는 문서가 8개를 넘으면 7장과 더미를 두고, 더미를 열면 모두 놓는다', () => {
    const loose = modelOf([...samples, ...Array.from({ length: 12 }, (_, i) => doc(`x${i}`))])
    const total = loose.loose.length
    expect(total).toBeGreaterThan(8)
    expect(drawn(loose, TOP).filter((key) => key.endsWith('|'))).toHaveLength(7)
    expect(place(loose, TOP).targets.get('m')?.on).toBe(true)
    const open = placeAll(loose, arrange(loose, 1152, 5_000), scene({ ...TOP, loose: true })).targets
    expect([...open].filter(([key, t]) => key[0] === 'c' && key.endsWith('|') && t.on)).toHaveLength(total)
    expect(navTo(loose, 'x0').loose).toBe(loose.loose.findIndex((d) => d.id === 'x0') >= 7)
    // 적으면 펼칠 것이 없습니다.
    expect(resolveNav({ ...TOP, loose: true }, model)).toEqual(TOP)
  })

  it('겹치는 카드를 끄면 문서마다 대표 팩에만 놓인다', () => {
    const keys = drawn(model, TOP, { showAll: false })
    expect(keys).toHaveLength(13)
    expect(new Set(keys.map((key) => key.split('|')[0])).size).toBe(13)
  })

  it('찾는 중에는 자리를 그대로 두고 맞지 않는 카드만 흐리게 한다', () => {
    const before = place(model, TOP).targets
    const after = place(model, TOP, { matched: new Set(['doc-5']) }).targets
    for (const [key, target] of after) {
      expect([target.x, target.y]).toEqual([before.get(key)!.x, before.get(key)!.y])
      if (key[0] === 'c' && before.get(key)!.o === 1) expect(target.o).toBeCloseTo(key.startsWith('c:doc-5|') ? 1 : 0.16)
    }
  })

  it('사라진 팩을 열어 두지 않고, 한 단계씩 위로 간다', () => {
    const big = model.groupOf.get('통계')!.id
    expect(resolveNav({ big: 'x', pack: '통계', loose: false }, model)).toEqual({ big, pack: '통계', loose: false })
    expect(resolveNav({ big, pack: '없는 팩', loose: false }, model)).toEqual({ big, pack: null, loose: false })
    expect(resolveNav({ big: '없음', pack: null, loose: false }, model)).toEqual(TOP)
    expect(parentOf(parentOf({ big, pack: '통계', loose: false }))).toEqual(TOP)
  })

  it('태그가 아주 많아도 자리를 빨리 정한다', () => {
    const docs = Array.from({ length: 300 }, (_, i) => doc(`d${i}`, `가${i % 60}`, `나${i % 37}`, `다${i % 23}`))
    const big = modelOf(docs)
    expect(cardPacks(docs).size).toBe(120)
    const start = performance.now()
    place(big, TOP)
    expect(performance.now() - start).toBeLessThan(300)
  })
})
