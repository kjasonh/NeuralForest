import type { DocLink } from '@/lib/documents/types'
import type { GraphNode } from '@/lib/graph/types'

/*
 * 시작 화면의 예시 그래프입니다.
 * 샘플 문서를 빼도 그대로 보이도록 문서 자료와 따로 둡니다.
 */

const node = (id: string, x: number, y: number, tone?: GraphNode['tone']): GraphNode => ({
  id,
  title: '',
  x,
  y,
  tone,
})

export const EXAMPLE_NODES: GraphNode[] = [
  node('a', -170, -110, 'pink'),
  node('b', -360, -190),
  node('c', -230, -270),
  node('d', -50, -300),
  node('e', -250, 40),
  node('f', -120, 130, 'pink'),
  node('g', 50, 210),
  node('h', 390, 20),
  node('i', 370, 170),
  node('j', 310, -120, 'sage'),
  node('k', 180, -30, 'peach'),
  node('l', 0, 40, 'rose'),
  node('m', 270, -290),
]

const link = (source: string, target: string, weight = 1): DocLink => ({
  source,
  target,
  shared: Array.from({ length: weight }, (_, i) => String(i)),
})

export const EXAMPLE_LINKS: DocLink[] = [
  link('a', 'b'),
  link('a', 'c'),
  link('a', 'e'),
  link('a', 'f'),
  link('a', 'l'),
  link('b', 'c'),
  link('c', 'd'),
  link('e', 'f'),
  link('e', 'l'),
  link('f', 'g'),
  link('f', 'l', 2),
  link('g', 'l'),
  link('h', 'i'),
  link('h', 'j'),
  link('j', 'k'),
  link('k', 'l'),
]
