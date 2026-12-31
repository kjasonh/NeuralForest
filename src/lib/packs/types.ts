/** 대표 팩을 정한 이유입니다. one은 팩이 하나뿐, said는 글에 이름이 많이 나옴, near는 글이 비슷함, manual은 직접 고름입니다. */
export type HomeWhy = 'one' | 'said' | 'near' | 'manual'

export interface Home {
  name: string
  why: HomeWhy
}

/** 홀로, 금, 은, 동, 기본 */
export type Tier = 0 | 1 | 2 | 3 | 4

/** 함께 쓰이는 태그끼리 묶은 것입니다. locked는 이름이나 색을 직접 바꾼 묶음입니다. */
export interface TagGroup {
  id: string
  tags: string[]
  locked: boolean
}

/** 카드팩의 표지. 한번 정하면 바뀌지 않습니다. */
export interface Cover {
  tag: string
  /** 큰 팩 안의 자리. 12개마다 다음 상자입니다. */
  slot: number
  /** 나무 번호 (cover.ts) */
  tree: number
}

export interface BigPack extends TagGroup {
  /** 직접 지은 이름. 없으면 든 카드팩의 이름을 잇습니다. */
  name: string | null
  /** 색 번호 (palette.ts) */
  color: number
  covers: Cover[]
}
