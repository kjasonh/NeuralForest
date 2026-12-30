/*
 * 화면과 서버가 /api/tags에서 주고받는 모양입니다. (PRD 10-4)
 */

export const MAX_TEXT = 10_000
export const MAX_AI_TAGS = 3
export const MAX_TAG_LENGTH = 20
/** 한 번에 보내는 태그 목록의 최대 개수. 넘으면 많이 쓰는 태그부터 보냅니다. */
export const MAX_KNOWN_TAGS = 500

export const FAILURE_REASONS = ['minute_limit', 'daily_limit', 'no_answer', 'region'] as const
export type FailureReason = (typeof FAILURE_REASONS)[number]

/**
 * AI를 쓸 수 있는지입니다.
 * locked는 로그인이 생기기 전(페이즈 6B)까지만 쓰는 상태로, 접근 키를 넣으면 풀립니다.
 */
export type Availability = 'ready' | 'locked' | 'region' | 'off'

export interface TagRequest {
  text: string
  tags: string[]
}
