import { describe, expect, it } from 'vitest'
import data from '@/lib/documents/sample-data.json'
import { buildLinks } from '@/lib/documents/rules'
import type { Doc } from '@/lib/documents/types'
import { createGraphLayout } from './layout'
import { nextNodeId } from './navigate'
import type { Point } from './types'

const samples = data.map(
  (d): Doc => ({
    id: d.id,
    title: d.title,
    type: 'md',
    file: '',
    hash: d.hash,
    addedAt: d.addedAt,
    status: 'done',
    tags: d.tags.map((name) => ({ name, source: 'ai' })),
    pages: [],
    pageCount: 1, excerpt: '', summary: '', home: null, tierPick: null, hasPreview: false,
  }),
)
const withTag = (docs: Doc[], id: string, name: string) =>
  docs.map((d): Doc => (d.id === id ? { ...d, tags: [...d.tags, { name, source: 'manual' }] } : d))
const run = (layout: ReturnType<typeof createGraphLayout>, docs: Doc[]) =>
  layout.update(
    docs.map((d) => d.id),
    buildLinks(docs),
  )
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const gaps = (points: Point[]) => points.flatMap((a, i) => points.slice(i + 1).map((b) => distance(a, b)))

describe('자동 배치', () => {
  it('같은 자료면 같은 그림이고, 점이 겹치지 않는다', () => {
    const first = run(createGraphLayout(), samples)
    expect(run(createGraphLayout(), samples)).toEqual(first)
    expect(first.size).toBe(13)
    expect(Math.min(...gaps([...first.values()]))).toBeGreaterThan(60)
  })

  it('태그 하나를 붙이면 그 점만 크게 움직인다', () => {
    const layout = createGraphLayout()
    const before = run(layout, samples)
    const after = run(layout, withTag(samples, 'doc-13', '통계'))
    const moved = (id: string) => distance(before.get(id)!, after.get(id)!)
    for (const { id } of samples) {
      if (['doc-1', 'doc-5', 'doc-6', 'doc-12'].includes(id)) expect(moved(id)).toBeLessThan(80)
      else if (id !== 'doc-13') expect(moved(id)).toBe(0)
    }
    // 새로 이어진 문서 가까이로 옵니다.
    const toStats = (p: Map<string, Point>) => distance(p.get('doc-13')!, p.get('doc-12')!)
    expect(toStats(after as Map<string, Point>)).toBeLessThan(toStats(before as Map<string, Point>))
  })

  it('문서를 더 넣어도 연결이 그대로인 점은 움직이지 않는다', () => {
    const layout = createGraphLayout()
    const before = run(layout, samples)
    const added: Doc = { ...samples[1], id: 'new', tags: [{ name: '논문작성', source: 'ai' }] }
    const after = run(layout, [added, ...samples])
    expect(after.get('doc-12')).toEqual(before.get('doc-12'))
    expect(Math.min(...gaps([...after.values()]))).toBeGreaterThan(40)
  })

  it('문서가 0개나 1개여도 멈추지 않는다', () => {
    const layout = createGraphLayout()
    expect(run(layout, []).size).toBe(0)
    const [only] = run(layout, samples.slice(0, 1)).values()
    expect(Number.isFinite(only.x) && Number.isFinite(only.y)).toBe(true)
  })

  // 보통 0.5초쯤 걸립니다. PC가 바쁠 때를 생각해 심하게 느려진 경우만 잡습니다.
  it('문서 500개를 배치해도 오래 멈추지 않는다', () => {
    const many = Array.from({ length: 500 }, (_, i): Doc => ({
      ...samples[0],
      id: `d${i}`,
      tags: [{ name: `t${i % 60}`, source: 'ai' }],
    }))
    const start = performance.now()
    run(createGraphLayout(), many)
    expect(performance.now() - start).toBeLessThan(5000)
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
