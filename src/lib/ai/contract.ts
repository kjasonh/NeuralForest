/*
 * 화면과 서버가 /api/tags에서 주고받는 모양입니다. (PRD 10-4)
 */

/** 문서 하나에서 보내는 글자 수 */
export const MAX_TEXT = 4_000
/** 한 번에 묶어 보내는 문서 수. 무료 한도는 글자보다 부르는 횟수가 먼저 찹니다. */
export const MAX_BATCH = 5
export const MAX_AI_TAGS = 3
export const MAX_TAG_LENGTH = 20
/** 한 번에 보내는 태그 목록의 최대 개수. 넘으면 많이 쓰는 태그부터 보냅니다. */
export const MAX_KNOWN_TAGS = 500

export const FAILURE_REASONS = ['minute_limit', 'daily_limit', 'no_answer', 'region'] as const
export type FailureReason = (typeof FAILURE_REASONS)[number]

/**
 * AI를 쓸 수 있는지입니다.
 * locked는 로그인하지 않은 것, off는 서버에 설정이 없는 것입니다.
 */
export type Availability = 'ready' | 'locked' | 'region' | 'off'

export interface TagRequest {
  /** 문서마다 고른 글자 */
  texts: string[]
  tags: string[]
}

export interface DocTags {
  tags: string[]
  /** 한 줄 설명. 쓸 수 없는 답이면 null이고, 앱이 본문의 첫 문장으로 바꿉니다. */
  summary: string | null
}
/** 보낸 순서대로입니다. 답이 빠졌거나 모양이 틀린 문서는 null입니다. */
export type TagResults = (DocTags | null)[]
