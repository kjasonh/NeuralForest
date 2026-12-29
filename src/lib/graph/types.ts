export type NodeTone = 'rose' | 'pink' | 'peach' | 'sage'

export interface Point {
  x: number
  y: number
}

/** 그래프가 그리는 점입니다. 문서 자료와 떼어 두어 시작 화면의 예시도 같은 그림을 씁니다. */
export interface GraphNode extends Point {
  id: string
  title: string
  tone?: NodeTone
}
