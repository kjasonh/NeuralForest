import 'server-only'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

/*
 * 로그인이 생기기 전까지 AI를 막는 임시 접근 키입니다. (개발 계획 5-2)
 * 페이즈 6B에서 로그인 확인이 동작하는 것을 시험한 뒤에만 없앱니다.
 */

export const ACCESS_COOKIE = 'nf_access'
const MIN_KEY_LENGTH = 32

/** 키가 없거나 짧으면 null이고, 그때는 모두 거절합니다. */
function accessKey(): string | null {
  const key = process.env.AI_ACCESS_KEY?.trim()
  return key && key.length >= MIN_KEY_LENGTH ? key : null
}

const sameText = (a: string, b: string) => {
  const digest = (text: string) => createHash('sha256').update(text).digest()
  return timingSafeEqual(digest(a), digest(b))
}

// 쿠키에는 키 대신 키로 만든 값을 둡니다. 키를 바꾸면 예전 쿠키는 쓸 수 없습니다.
const tokenOf = (key: string) => createHmac('sha256', key).update('nf-access-v1').digest('hex')

/** 맞는 키면 쿠키에 넣을 값을, 아니면 null을 돌려줍니다. */
export function issueAccessToken(input: unknown): string | null {
  const key = accessKey()
  return key && typeof input === 'string' && sameText(input.trim(), key) ? tokenOf(key) : null
}

export function hasAccess(token: string | undefined): boolean {
  const key = accessKey()
  return key !== null && token !== undefined && sameText(token, tokenOf(key))
}
