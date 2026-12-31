export type NodeTone = 'rose' | 'pink' | 'peach' | 'sage'

export interface Point {
  x: number
  y: number
}

/** 시작 화면의 예시 그래프가 그리는 점입니다. */
export interface GraphNode extends Point {
  id: string
  title: string
  tone?: NodeTone
}
