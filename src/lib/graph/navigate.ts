import type { Point } from './types'

const DIRECTIONS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
}

/**
 * 키보드로 옮겨 갈 점을 고릅니다. 화살표는 그 방향에서 가장 가까운 점으로,
 * Page Up과 Page Down은 목록 순서로, Home과 End는 처음과 끝으로 갑니다.
 * 그래프가 쓰지 않는 키면 null입니다.
 */
export function nextNodeId<T extends Point & { id: string }>(nodes: T[], currentId: string, key: string): string | null {
  const index = nodes.findIndex((n) => n.id === currentId)
  if (index < 0) return nodes[0]?.id ?? null
  if (key === 'Home') return nodes[0].id
  if (key === 'End') return nodes[nodes.length - 1].id
  if (key === 'PageDown') return nodes[(index + 1) % nodes.length].id
  if (key === 'PageUp') return nodes[(index - 1 + nodes.length) % nodes.length].id

  const direction = DIRECTIONS[key]
  if (!direction) return null
  const from = nodes[index]
  let best = currentId
  let bestCost = Infinity
  for (const node of nodes) {
    const dx = node.x - from.x
    const dy = node.y - from.y
    const along = dx * direction.x + dy * direction.y
    if (along <= 0) continue
    const aside = Math.abs(dx * direction.y) + Math.abs(dy * direction.x)
    const cost = along + aside * 2
    if (cost < bestCost) {
      bestCost = cost
      best = node.id
    }
  }
  return best
}
