import 'server-only'
import type { NextRequest } from 'next/server'
import { MAX_TAG_LENGTH } from '@/lib/ai/contract'
import { MAX_SUMMARY } from '@/lib/documents/summary'
import type { Tag } from '@/lib/documents/types'
import { readJson } from './body'
import { currentUser, type CurrentUser } from './current-user'

/*
 * 보관함 요청의 공통 처리입니다. 로그인을 확인하지 않고는 아무 일도 할 수 없습니다. (ST-01, ST-04)
 */

export const reply = (body: object, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export const badRequest = () => reply({ error: 'bad_request' }, 400)

type Fields = Record<string, unknown>
interface Context {
  /** 주소에 [id]가 없는 요청에는 값이 없습니다. */
  params: Promise<{ id?: string } | undefined>
}

/** 함수가 받을 수 있는 크기(4.5MB)보다 조금 작습니다. */
const MAX_BODY_BYTES = 4_400_000

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)

/** 로그인, 문서 번호, 요청의 모양을 확인한 뒤에 처리합니다. */
export function forUser(
  handle: (input: { user: CurrentUser; body: Fields; id: string }) => Promise<Response>,
  { maxBytes = 100_000, hasBody = true } = {},
) {
  return async (request: NextRequest, context: Context) => {
    try {
      const user = await currentUser(request)
      if (!user) return reply({ error: 'login' }, 401)
      const id = (await context.params)?.id ?? ''
      if (id && !isUuid(id)) return reply({ error: 'not_found' }, 404)
      const body = hasBody ? await readJson(request, Math.min(maxBytes, MAX_BODY_BYTES)) : {}
      if (typeof body !== 'object' || body === null) return badRequest()
      return await handle({ user, body: body as Fields, id })
    } catch (error) {
      // DB 오류의 설명에는 문서 글자가 들어 있을 수 있어 종류만 남깁니다.
      console.error('request failed', error instanceof Error ? error.name : 'unknown')
      return reply({ error: 'failed' }, 500)
    }
  }
}

export const isTagName = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && [...value].length <= MAX_TAG_LENGTH && !/[,\p{Cc}]/u.test(value)

/** 한 줄 설명. 없으면 빈 글자이고, 모양이 틀리면 null입니다. */
export function parseSummary(value: unknown = ''): string | null {
  if (typeof value !== 'string') return null
  const text = value.toWellFormed().replace(/\p{Cc}/gu, ' ').trim()
  return [...text].length <= MAX_SUMMARY ? text : null
}

export function parseTags(value: unknown): Tag[] | null {
  if (!Array.isArray(value) || value.length > 50) return null
  const valid = value.every(
    (tag: Partial<Tag> | null) => isTagName(tag?.name) && ['ai', 'rule', 'manual'].includes(tag?.source ?? ''),
  )
  return valid ? value.map(({ name, source }: Tag) => ({ name, source })) : null
}
