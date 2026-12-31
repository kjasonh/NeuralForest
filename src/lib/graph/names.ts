import { clipText, textWidth } from '@/lib/packs/cover'
import type { GraphIndex } from './explore'
import type { Scene, SceneNode } from './layout'

/*
 * 그래프에 이름을 적을 자리를 고릅니다. 이름은 화면에서 늘 같은 크기이고, 점이나 다른 이름을 가리지 않습니다. (OP-04)
 */

export interface Name {
  key: string
  kind: 'main' | 'pack' | 'title'
  x: number
  y: number
  text: string
  size: number
}

interface Options {
  scene: Scene
  index: GraphIndex
  /** 배율. 키울수록 이름이 들어갈 자리가 늘어납니다. */
  k: number
  /** 마우스를 올린 점과 가운데 점 */
  hot: string | null
  center: string | null
  neighbors: ReadonlyMap<string, ReadonlySet<string>>
  /** 제목 모두 보기 */
  all: boolean
  matched: ReadonlySet<string> | null
}

export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

const FONT = 13
/** 제목의 폭. 모두 볼 때 자리가 없으면 짧은 폭으로 한 번 더 찾습니다. */
const ROOMS = [130, 90]

export const boxOf = ({ x, y, text, size }: Pick<Name, 'x' | 'y' | 'text' | 'size'>): Box => {
  const half = (textWidth(text) * size) / 2
  return { left: x - half, top: y - size * 0.9, right: x + half, bottom: y + size * 0.3 }
}
export const overlaps = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

export const bundleName = (tag: string | null) => (tag === null ? '다른 팩' : tag || '팩에 없는 문서')

/** wanted는 적으려던 제목의 수이고, placed는 그 가운데 자리를 찾은 수입니다. */
export function placeNames({ scene, index, k, hot, center, neighbors, all, matched }: Options): { names: Name[]; wanted: number; placed: number } {
  const size = FONT / k
  const titleOf = (node: SceneNode) => index.docs.get(node.docId!)!.title
  const taken: { key: string; box: Box }[] = scene.nodes.map((n) => ({
    key: n.key,
    box: { left: n.x - n.radius, top: n.y - n.radius, right: n.x + n.radius, bottom: n.y + n.radius },
  }))
  const names: Name[] = []
  const free = (name: Name) => {
    const box = boxOf(name)
    return !taken.some((t) => t.key !== name.key && overlaps(box, t.box))
  }
  const put = (name: Name) => {
    taken.push({ key: name.key, box: boxOf(name) })
    names.push(name)
  }

  const hotNode = scene.nodes.find((n) => n.key === hot)
  const centerNode = scene.nodes.find((n) => n.key === center)
  if (hotNode) {
    const text = hotNode.docId !== null ? titleOf(hotNode) : `${bundleName(hotNode.tag)} ${hotNode.folded.length}개 더`
    put({ key: hotNode.key, kind: 'main', x: hotNode.x, y: hotNode.y + hotNode.radius + size * 1.2, text: clipText(text, 320, FONT), size })
  }
  if (centerNode && centerNode !== hotNode) {
    const name: Name = { key: centerNode.key, kind: 'main', x: centerNode.x, y: centerNode.y + centerNode.radius + size * 1.5, text: clipText(titleOf(centerNode), 220, FONT), size: size * 1.1 }
    if (!hotNode || free(name)) put(name)
  }
  for (const { tag, nodes } of scene.areas) {
    const x = nodes.reduce((sum, n) => sum + n.x, 0) / nodes.length
    const y = Math.min(...nodes.map((n) => n.y - n.radius)) - size * 0.9
    put({ key: `area ${tag}`, kind: 'pack', x, y, text: clipText(tag, 240, FONT), size: size * 1.08 })
  }

  const near = all ? null : hot !== null ? neighbors.get(hot) : center !== null ? neighbors.get(center) : null
  const rest = scene.nodes
    .filter((n) => n.docId !== null && n !== hotNode && n !== centerNode)
    .filter((n) => (matched && !hotNode ? matched.has(n.docId!) : !near || near.has(n.key)))
    .sort((a, b) => b.radius - a.radius)
  let placed = 0
  for (const node of rest) {
    const name = findPlace(node, titleOf(node), size, all, free)
    if (!name) continue
    put(name)
    placed++
  }
  return { names, wanted: rest.length, placed }
}

/** 평소에는 점의 아래에만 적고, 모두 볼 때는 위, 오른쪽, 왼쪽에서도 빈 자리를 찾습니다. */
function findPlace({ key, x, y, radius }: SceneNode, title: string, size: number, all: boolean, free: (name: Name) => boolean): Name | null {
  for (const room of all ? ROOMS : ROOMS.slice(0, 1)) {
    const text = clipText(title, room, FONT)
    const aside = radius + size * 0.4 + (textWidth(text) * size) / 2
    const spots = [
      { x, y: y + radius + size * 1.15 },
      { x, y: y - radius - size * 0.5 },
      { x: x + aside, y: y + size * 0.35 },
      { x: x - aside, y: y + size * 0.35 },
    ]
    for (const spot of all ? spots : spots.slice(0, 1)) {
      const name: Name = { key, kind: 'title', text, size, ...spot }
      if (free(name)) return name
    }
  }
  return null
}
