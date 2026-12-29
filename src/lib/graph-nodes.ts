import type { Doc } from '@/lib/documents/types'

export type NodeTone = 'rose' | 'pink' | 'peach' | 'sage'

/** 그래프가 그리는 점입니다. 문서 자료와 떼어 두어 시작 화면의 예시도 같은 그림을 씁니다. */
export interface GraphNode {
  id: string
  title: string
  x: number
  y: number
  tone?: NodeTone
}

// 시제품의 고정 좌표입니다. 페이즈 3에서 자동 배치로 바꾸면서 지웁니다.
const POSITIONS: Record<string, [number, number]> = {
  'doc-1': [-170, -110],
  'doc-2': [-360, -190],
  'doc-3': [-230, -270],
  'doc-4': [-50, -300],
  'doc-5': [-250, 40],
  'doc-6': [-120, 130],
  'doc-7': [50, 210],
  'doc-8': [390, 20],
  'doc-9': [370, 170],
  'doc-10': [310, -120],
  'doc-11': [180, -30],
  'doc-12': [0, 40],
  'doc-13': [270, -290],
  'demo-1': [-300, 170],
  'demo-2': [210, 110],
  'demo-3': [60, -200],
}

export function toGraphNodes(docs: Doc[]): GraphNode[] {
  return docs.map(({ id, title }) => {
    const [x, y] = POSITIONS[id] ?? [0, 0]
    return { id, title, x, y }
  })
}
