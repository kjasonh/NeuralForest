import { forceCollide, forceManyBody, forceSimulation, forceX, forceY } from 'd3-force'
import { bundleNode, bundlesOf, docNode, linesOf, type Explore, type GraphIndex, type Line } from './explore'
import type { Point } from './types'

/*
 * 점의 자리를 정합니다. 같은 팩의 점끼리 모으고, 이미 보이던 점은 되도록 그 자리에 둡니다.
 */

export interface SceneNode extends Point {
  key: string
  /** 접은 묶음이면 null입니다. */
  docId: string | null
  /** 묶음에 든 문서. 문서 점이면 비어 있습니다. */
  folded: string[]
  /** 모인 팩의 이름 */
  tag: string | null
  radius: number
  /** 나타날 때 출발하는 자리 */
  from: Point
  isNew: boolean
}

export interface Scene {
  nodes: SceneNode[]
  lines: Line[]
  /** 팩마다 모인 점 */
  areas: { tag: string; nodes: SceneNode[] }[]
}

const BUNDLE_RADIUS = 19
/** 점의 지름과, 많이 이어진 문서에서 더 커지는 만큼 */
const DOT = 13
const DOT_GROWTH = 12
const GOLDEN = 2.4
/** 자리를 고쳐 잡는 횟수. 늘려도 모양은 거의 같고 여는 시간만 늘어납니다. */
const TICKS = 110
const COOLING = 1 - 0.001 ** (1 / TICKS)

interface Area extends Point {
  tag: string | null
  nodes: SceneNode[]
  radius: number
}

export interface SceneLayout {
  arrange(index: GraphIndex, now: Explore): Scene
}

/** 앞에서 정한 자리를 기억하는 배치입니다. 카드팩과 그래프를 오가도 점의 자리가 그대로입니다. */
export function createSceneLayout(): SceneLayout {
  let places = new Map<string, Point>()
  let anchors = new Map<string | null, Point>()
  let start = ''
  let last: { index: GraphIndex; now: Explore; scene: Scene } | null = null

  return {
    arrange(index, now) {
      if (last?.index === index && last.now === now) return last.scene
      const startKey = JSON.stringify(now.from)
      if (startKey !== start) {
        places = new Map()
        anchors = new Map()
        start = startKey
      }
      const bundles = bundlesOf(index, now)
      const nodes: SceneNode[] = [...now.shown.keys()].map((id) => ({
        key: docNode(id),
        docId: id,
        folded: [],
        tag: index.home(id),
        radius: (DOT + index.weight(id) * DOT_GROWTH) / 2 + (id === now.center ? 4 : 0),
        x: 0,
        y: 0,
        from: { x: 0, y: 0 },
        isNew: false,
      }))
      for (const { tag, docs } of bundles) {
        nodes.push({ key: bundleNode(tag), docId: null, folded: docs, tag, radius: BUNDLE_RADIUS, x: 0, y: 0, from: { x: 0, y: 0 }, isNew: false })
      }

      const byTag = new Map<string | null, SceneNode[]>()
      for (const node of nodes) byTag.set(node.tag, [...(byTag.get(node.tag) ?? []), node])
      const middle = now.center !== null ? index.home(now.center) : 'tag' in now.from ? now.from.tag : ''
      const areas = [...byTag]
        .sort((a, b) => b[1].length - a[1].length)
        .map(([tag, list], i): Area => {
          const angle = i * GOLDEN
          const first = tag === middle ? { x: 0, y: 0 } : { x: Math.cos(angle) * 300, y: Math.sin(angle) * 190 }
          return { tag, nodes: list, radius: 30 * Math.sqrt(list.length) + 44, ...(anchors.get(tag) ?? first) }
        })
      // 화면이 가로로 길어 세로로 더 모읍니다.
      forceSimulation(areas)
        .alphaDecay(COOLING)
        .force('apart', forceCollide<Area>((a) => a.radius).strength(1).iterations(3))
        .force('x', forceX<Area>(0).strength((a) => (a.tag === middle ? 0.2 : 0.05)))
        .force('y', forceY<Area>(0).strength((a) => (a.tag === middle ? 0.25 : 0.11)))
        .stop()
        .tick(TICKS)
      anchors = new Map(areas.map(({ tag, x, y }) => [tag, { x, y }]))

      nodes.forEach((node, i) => {
        const area = anchors.get(node.tag)!
        const before = places.get(node.key)
        const via = node.docId !== null ? now.shown.get(node.docId) : null
        node.isNew = !before
        node.from = before ?? (via ? places.get(docNode(via)) : undefined) ?? area
        node.x = before?.x ?? area.x + Math.cos(i * GOLDEN) * 30
        node.y = before?.y ?? area.y + Math.sin(i * GOLDEN) * 30
      })
      forceSimulation(nodes)
        .alphaDecay(COOLING)
        .force('apart', forceCollide<SceneNode>((n) => n.radius + 15).iterations(2))
        .force('x', forceX<SceneNode>((n) => anchors.get(n.tag)!.x).strength(0.16))
        .force('y', forceY<SceneNode>((n) => anchors.get(n.tag)!.y).strength(0.16))
        .force('push', forceManyBody().strength(-60).distanceMax(160))
        .stop()
        .tick(TICKS)
      places = new Map(nodes.map(({ key, x, y }) => [key, { x, y }]))

      const scene: Scene = {
        nodes,
        lines: linesOf(index, now, bundles),
        areas: areas.flatMap(({ tag, nodes: list }) => (tag ? [{ tag, nodes: list }] : [])),
      }
      last = { index, now, scene }
      return scene
    },
  }
}

/** 점들을 감싸는 가장 작은 볼록한 테두리입니다. */
export function hull(points: Point[]): Point[] {
  if (points.length < 3) return points
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  const half = (list: Point[]) => {
    const edge: Point[] = []
    for (const p of list) {
      while (edge.length > 1) {
        const [a, b] = edge.slice(-2)
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break
        edge.pop()
      }
      edge.push(p)
    }
    return edge.slice(0, -1)
  }
  return [...half(sorted), ...half(sorted.reverse())]
}
