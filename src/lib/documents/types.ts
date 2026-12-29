/** 문서 자료의 모양입니다. PRD 10-2를 따릅니다. */

export type TagSource = 'ai' | 'rule' | 'manual'
export type DocType = 'pdf' | 'md'
export type DocStatus = 'analyzing' | 'done' | 'no_text'

export interface Tag {
  name: string
  source: TagSource
}

export interface Doc {
  id: string
  title: string
  type: DocType
  /** 원본을 열 주소. 페이즈 6부터는 드라이브 파일 번호입니다. */
  file: string
  /** 파일 내용으로 만든 고유값(SHA-256) */
  hash: string
  /** 추가한 시각 (ISO 8601) */
  addedAt: string
  status: DocStatus
  tags: Tag[]
  /** 쪽별로 뽑은 글자. MD는 한 칸에 모두 담습니다. */
  pages: string[]
}

export interface TagCount {
  name: string
  count: number
}

export interface DocLink {
  source: string
  target: string
  shared: string[]
}

export interface RelatedDoc {
  doc: Doc
  shared: string[]
}

export interface Snippet {
  before: string
  match: string
  after: string
}
