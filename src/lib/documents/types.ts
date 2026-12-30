/** 문서 자료의 모양입니다. PRD 10-2를 따릅니다. */

import type { Home, Tier } from '@/lib/packs/types'

export type TagSource = 'ai' | 'rule' | 'manual'
export type DocType = 'pdf' | 'md'
export type DocStatus = 'analyzing' | 'done' | 'no_text'
/** ai는 넣은 뒤 AI에 보내고, rule은 브라우저 안에서 간이 태그만 붙입니다. */
export type ImportMode = 'ai' | 'rule'

export interface Tag {
  name: string
  source: TagSource
}

export interface Doc {
  id: string
  title: string
  type: DocType
  /** 원본을 바로 열 수 있는 주소. 드라이브에서 받아야 하면 비어 있습니다. */
  file: string
  /** 드라이브 파일 번호 */
  driveFileId?: string | null
  /** 드라이브에서 골라 연결한 원본인지. 앱에서 지우지 않습니다. (IN-09) */
  driveLinked?: boolean
  /** 원본이나 글자를 저장하지 못한 문서입니다. (ST-08) */
  unsaved?: boolean
  mode?: ImportMode
  /** 파일 내용으로 만든 고유값(SHA-256) */
  hash: string
  /** 추가한 시각 (ISO 8601) */
  addedAt: string
  status: DocStatus
  tags: Tag[]
  /** 쪽별로 뽑은 글자. MD는 한 칸에 모두 담습니다. 아직 불러오지 않았으면 비어 있습니다. */
  pages: string[]
  pageCount: number
  /** 카드에 보여 줄 MD 본문의 앞부분 */
  excerpt: string
  /** 한 줄 설명 */
  summary: string
  /** 대표 팩 */
  home: Home | null
  /** 직접 고른 카드 등급. 없으면 자동입니다. */
  tierPick: Tier | null
  /** PDF 첫 쪽 그림이 있는지 */
  hasPreview: boolean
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

/** 본문에서 처음 찾은 곳 */
export interface BodyHit extends Snippet {
  /** 1부터 세는 쪽 번호 */
  page: number
}
