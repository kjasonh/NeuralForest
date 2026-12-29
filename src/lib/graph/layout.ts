import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY } from 'd3-force'
import type { DocLink } from '@/lib/documents/types'
import type { Point } from './types'

/*
 * 점의 자리를 정합니다. (GR-01) 같은 문서와 연결이면 늘 같은 그림이 나옵니다.
 * 태그를 고치면 연결이 바뀐 점만 움직이고, 나머지는 제자리에 둡니다.
 */

type Positions = ReadonlyMap<string, Point>
type Neighbors = Map<string, Set<string>>

interface Previous {
  positions: Positions
  neighbors: Neighbors
}

interface SimNode extends Point {
  id: string
  fx?: number
  fy?: number
  home?: Point
  /** 0이면 자유롭게 움직이고, 클수록 원래 자리에 머뭅니다. */
  hold: number
}

function toNeighbors(ids: string[], links: DocLink[]): Neighbors {
  const neighbors: Neighbors = new Map(ids.map((id) => [id, new Set()]))
  for (const { source, target } of links) {
    neighbors.get(source)?.add(target)
    neighbors.get(target)?.add(source)
  }
  return neighbors
}

/** 두 이웃 묶음이 얼마나 같은지 0~1로 나타냅니다. */
function similarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1
  let shared = 0
  for (const id of a) if (b.has(id)) shared++
  return shared / (a.size + b.size - shared)
}

const average = (points: Point[]): Point => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
})

function computeLayout(ids: string[], links: DocLink[], neighbors: Neighbors, previous: Previous | null): Positions {
  const kept = previous ? ids.filter((id) => previous.positions.has(id)).length : 0
  // 새 문서가 더 많으면 처음부터 다시 배치하는 편이 보기 좋습니다.
  const base = previous && kept >= ids.length - kept ? previous : null

  const nodes = ids.map((id, i): SimNode => {
    const around = neighbors.get(id) ?? new Set()
    const home = base?.positions.get(id)
    if (base && home) {
      const same = similarity(around, base.neighbors.get(id) ?? new Set())
      if (same === 1) return { id, ...home, fx: home.x, fy: home.y, hold: 1 }
      return { id, ...home, home, hold: same }
    }
    // 새 점은 이어진 문서 옆에서 시작합니다. 각도를 달리해 같은 자리에 겹치지 않게 합니다.
    const angle = i * 2.4
    const near = [...around].flatMap((n) => base?.positions.get(n) ?? [])
    const center = near.length > 0 ? average(near) : { x: 0, y: 0 }
    const distance = near.length > 0 ? 60 : 30 * Math.sqrt(i + 1)
    return { id, x: center.x + distance * Math.cos(angle), y: center.y + distance * Math.sin(angle), hold: 0 }
  })

  if (nodes.every((n) => n.fx !== undefined)) return new Map(nodes.map(({ id, x, y }) => [id, { x, y }]))

  // 문서가 많을수록 되풀이를 줄여 화면이 멈추지 않게 합니다.
  const ticks = Math.round(Math.min(300, Math.max(60, 30000 / nodes.length)))
  forceSimulation(nodes)
    .force(
      'link',
      forceLink<SimNode, { source: string; target: string }>(links.map(({ source, target }) => ({ source, target })))
        .id((n) => n.id)
        .distance(130),
    )
    .force('charge', forceManyBody().strength(-700).distanceMax(700))
    .force('collide', forceCollide(42))
    // 화면이 가로로 길어 세로로 더 모읍니다. 떨어진 묶음이 멀리 날아가지 않게도 합니다.
    .force('x', forceX<SimNode>((n) => n.home?.x ?? 0).strength((n) => (n.home ? n.hold * 0.8 : 0.05)))
    .force('y', forceY<SimNode>((n) => n.home?.y ?? 0).strength((n) => (n.home ? n.hold * 0.8 : 0.1)))
    .alphaDecay(1 - 0.001 ** (1 / ticks))
    .stop()
    .tick(ticks)

  return new Map(nodes.map(({ id, x, y }) => [id, { x, y }]))
}

export interface GraphLayout {
  update(ids: string[], links: DocLink[]): Positions
}

/** 앞에서 정한 자리를 기억하는 배치입니다. 문서와 그래프를 오가도 점의 자리가 그대로입니다. */
export function createGraphLayout(): GraphLayout {
  let key = ''
  let previous: Previous | null = null

  return {
    update(ids, links) {
      const nextKey = JSON.stringify([ids, links.map((l) => [l.source, l.target])])
      if (previous && nextKey === key) return previous.positions
      const neighbors = toNeighbors(ids, links)
      const positions = computeLayout(ids, links, neighbors, previous)
      key = nextKey
      previous = { positions, neighbors }
      return positions
    },
  }
}
