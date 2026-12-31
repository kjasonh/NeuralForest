import { describe, expect, it } from 'vitest'
import data from '@/lib/documents/sample-data.json'
import { buildLinks } from '@/lib/documents/rules'
import type { Doc } from '@/lib/documents/types'
import { bigPacks, buildPackModel } from '@/lib/packs/rules'
import { bundlesOf, createIndex, docNode, goBack, linesOf, MAX_LINES, MAX_POINTS, moveTo, prune, startAt, unfold, type Explore } from './explore'
import { createSceneLayout, hull } from './layout'
import { boxOf, overlaps, placeNames } from './names'
import { nextNodeId } from './navigate'

const doc = (id: string, ...names: string[]) =>
  ({ id, home: null, tags: names.map((name) => ({ name, source: 'ai' })) }) as unknown as Doc
function indexOf(docs: Doc[]) {
  let n = 0
  const model = buildPackModel(docs, bigPacks(docs, [], () => `g${n++}`).map((g) => ({ ...g, name: null, color: 0, covers: [] })))
  return createIndex(docs, buildLinks(docs), model.packs, model.homes)
}
const samples = data.map((d) => doc(d.id, ...d.tags))
const small = indexOf(samples)
/** 태그 40개를 셋씩 붙인 문서 1,000개 */
const many = Array.from({ length: 1000 }, (_, i) => doc(`d${i}`, `t${i % 40}`, `t${(i * 7) % 40}`, `t${(i * 13 + 5) % 40}`))
const large = indexOf(many)

describe('조금씩 펼치는 그래프 (GR-01~03)', () => {
  it('문서가 1,000개여도 점과 선이 상한을 넘지 않고, 어디를 눌러도 같다', () => {
    const layout = createSceneLayout()
    let now: Explore = startAt(large, { tag: 't3' })
    for (let turn = 0; turn < 12; turn++) {
      const scene = layout.arrange(large, now)
      expect(scene.nodes.length).toBeLessThanOrEqual(MAX_POINTS)
      expect(scene.lines.length).toBeLessThanOrEqual(MAX_LINES)
      expect(new Set(scene.nodes.map((n) => n.key)).size).toBe(scene.nodes.length)
      expect(scene.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true)
      const bundle = bundlesOf(large, now)[0]
      now = turn % 3 === 2 && bundle ? unfold(large, now, bundle.docs) : moveTo(large, now, [...now.shown.keys()][(turn * 5) % now.shown.size])
      if (now.center !== null) expect(now.shown.has(now.center)).toBe(true)
    }
  })

  it('보이는 문서와 접은 묶음을 더하면 가운데 문서와 이어진 문서가 모두 있다', () => {
    const now = startAt(large, { doc: 'd17' })
    const all = new Set([...now.shown.keys(), ...bundlesOf(large, now).flatMap((b) => b.docs)])
    expect(large.near('d17').every((n) => all.has(n.id))).toBe(true)
  })

  it('작은 보관함에서는 이어진 문서를 모두 펼치고, 많이 겹치는 문서가 먼저다', () => {
    const now = startAt(small, { doc: 'doc-12' })
    expect(small.near('doc-12')[0].id).toBe('doc-6')
    expect([...now.shown.keys()].sort()).toEqual(['doc-12', ...small.near('doc-12').map((n) => n.id)].sort())
    expect(bundlesOf(small, now)).toEqual([])
    expect(linesOf(small, now, []).filter((l) => l.mine)).toHaveLength(small.degree('doc-12'))
  })

  it('한 단계 뒤로 가면 앞의 모습 그대로다', () => {
    const first = startAt(small, { tag: '통계' })
    const [a, b] = [...first.shown.keys()]
    const second = moveTo(small, first, a)
    expect(goBack(moveTo(small, second, b))).toEqual(second)
    expect(goBack(second)).toEqual(first)
    expect(goBack(first)).toBe(first)
  })

  it('다른 문서로 옮겨도 이미 보이던 점은 가까이에 남는다', () => {
    const layout = createSceneLayout()
    const first = startAt(large, { tag: 't3' })
    const before = new Map(layout.arrange(large, first).nodes.map((n) => [n.key, n]))
    const after = layout.arrange(large, moveTo(large, first, [...first.shown.keys()][4]))
    const kept = after.nodes.filter((n) => before.has(n.key))
    expect(kept.length).toBeGreaterThan(15)
    for (const node of kept) expect(node.from).toEqual({ x: before.get(node.key)!.x, y: before.get(node.key)!.y })
    expect(createSceneLayout().arrange(large, first).nodes.map((n) => [n.x, n.y])).toEqual([...before.values()].map((n) => [n.x, n.y]))
  })

  it('지운 문서는 그래프와 되돌아갈 자리에서도 빠진다', () => {
    const now = moveTo(small, startAt(small, { tag: '통계' }), 'doc-12')
    expect(prune(small, now)).toBe(now)
    const without = indexOf(samples.filter((d) => d.id !== 'doc-12'))
    const next = prune(without, now)!
    expect([next, ...next.trail].some((s) => s.center === 'doc-12' || s.shown.has('doc-12'))).toBe(false)
    expect(prune(without, startAt(small, { doc: 'doc-12' }))).toBeNull()
  })

  it('이어진 문서가 없는 문서에서 시작해도 멈추지 않는다', () => {
    const alone = indexOf([doc('a')])
    const scene = createSceneLayout().arrange(alone, startAt(alone, { doc: 'a' }))
    expect(scene.nodes.map((n) => n.key)).toEqual([docNode('a')])
    expect(scene.areas).toEqual([])
  })

  it('팩을 감싸는 테두리는 안쪽 점을 뺀다', () => {
    const square = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }]
    expect(hull([...square, { x: 2, y: 2 }, { x: 2, y: 0 }]).sort((a, b) => a.x - b.x || a.y - b.y)).toEqual([...square].sort((a, b) => a.x - b.x || a.y - b.y))
    expect(hull([{ x: 1, y: 1 }])).toHaveLength(1)
  })
})

describe('키보드로 점 옮기기', () => {
  const nodes = [
    { id: 'a', x: 0, y: 0 },
    { id: 'b', x: 100, y: 10 },
    { id: 'c', x: 90, y: 200 },
    { id: 'd', x: -50, y: 0 },
  ]

  it('화살표 방향에서 가까운 점으로 간다', () => {
    expect(nextNodeId(nodes, 'a', 'ArrowRight')).toBe('b')
    expect(nextNodeId(nodes, 'a', 'ArrowLeft')).toBe('d')
    expect(nextNodeId(nodes, 'b', 'ArrowDown')).toBe('c')
  })

  it('그 방향에 점이 없으면 그대로 있고, 다른 키는 쓰지 않는다', () => {
    expect(nextNodeId(nodes, 'd', 'ArrowLeft')).toBe('d')
    expect(nextNodeId(nodes, 'a', 'Tab')).toBeNull()
    expect(nextNodeId([], 'a', 'ArrowLeft')).toBeNull()
  })

  it('Page Down으로 모든 점을 돈다', () => {
    const seen = new Set<string>()
    let id = 'a'
    for (let i = 0; i < nodes.length; i++) seen.add((id = nextNodeId(nodes, id, 'PageDown')!))
    expect(seen.size).toBe(4)
    expect(nextNodeId(nodes, 'a', 'PageUp')).toBe('d')
  })
})

describe('점 크기 (OP-04)', () => {
  it('문서가 적으면 이어진 문서 7개를 가장 큰 점으로 본다', () => {
    for (const d of samples) expect(small.weight(d.id)).toBeCloseTo(Math.min(1, small.degree(d.id) / 7))
  })

  it('문서가 많아도 이어진 문서가 많은 점이 더 크다', () => {
    // i번 문서에 태그를 1~4개 붙여 이어진 수를 다르게 합니다.
    const mixed = indexOf(Array.from({ length: 1000 }, (_, i) => doc(`m${i}`, ...Array.from({ length: 1 + (i % 4) }, (_, n) => `t${(i * (n + 3) + n * 11) % 40}`))))
    const ids = [...mixed.docs.keys()].sort((a, b) => mixed.degree(a) - mixed.degree(b))
    const [low, high] = [mixed.weight(ids[100]), mixed.weight(ids[900])]
    expect(mixed.degree(ids[0])).toBeGreaterThan(7)
    expect(high - low).toBeGreaterThan(0.3)
    expect(ids.every((id, i) => i === 0 || mixed.weight(id) >= mixed.weight(ids[i - 1]))).toBe(true)
    expect(mixed.weight(ids.at(-1)!)).toBe(1)
  })
})

describe('제목 모두 보기 (OP-04)', () => {
  const titled = indexOf(many.map((d, i) => ({ ...d, title: `통계 자료 ${i + 1}: 개념과 예시` })))
  const scene = createSceneLayout().arrange(titled, startAt(titled, { tag: 't3' }))
  const place = (k: number, all = true) =>
    placeNames({ scene, index: titled, k, hot: null, center: null, neighbors: new Map(), all, matched: null })

  it('제목이 다른 점이나 이름을 가리지 않는다', () => {
    const { names, wanted, placed } = place(1)
    const titles = names.filter((n) => n.kind === 'title')
    expect(titles).toHaveLength(placed)
    expect(placed).toBeGreaterThan(5)
    expect(placed).toBeLessThanOrEqual(wanted)
    for (const title of titles) {
      const box = boxOf(title)
      expect(names.some((other) => other !== title && overlaps(box, boxOf(other)))).toBe(false)
      const dots = scene.nodes.filter((n) => n.key !== title.key)
      expect(dots.some((n) => overlaps(box, { left: n.x - n.radius, top: n.y - n.radius, right: n.x + n.radius, bottom: n.y + n.radius }))).toBe(false)
    }
  })

  it('켜면 끌 때보다 제목이 많이 보인다', () => {
    expect(place(1).placed).toBeGreaterThan(place(1, false).placed)
  })

  it('확대하면 모든 제목이 보인다', () => {
    const { wanted, placed } = place(4)
    expect(placed).toBe(wanted)
  })
})
