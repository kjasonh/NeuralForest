import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseAnswer, reasonOf } from '@/lib/server/gemini'
import { GET, POST } from './tags/route'

const takeAiCall = vi.fn(async () => true)
const signedIn = vi.fn()
vi.mock('@/lib/server/current-user', () => ({ currentUser: () => signedIn() as Promise<unknown> }))
const gemini = vi.fn<typeof fetch>()
const answer = (text: string, finishReason = 'STOP') => ({ candidates: [{ finishReason, content: { parts: [{ text }] } }] })

beforeEach(() => {
  signedIn.mockReset().mockResolvedValue({ id: 'me', email: 'me@example.com', library: { takeAiCall } })
  takeAiCall.mockReset().mockResolvedValue(true)
  vi.stubEnv('GEMINI_API_KEY', 'fake-gemini-key')
  vi.stubEnv('AI_SIMULATE', '')
  vi.stubEnv('VERCEL', '')
  vi.stubGlobal('fetch', gemini)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  gemini.mockReset().mockImplementation(async () => Response.json(answer('{"docs":[{"id":1,"tags":["통계"]}]}')))
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const good = { texts: ['본문'], tags: ['통계'] }
function request(method: 'GET' | 'POST', body?: unknown, headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost/api/tags', {
    method,
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
}

describe('막기 (개발 계획 3-1)', () => {
  const refused = async (req: NextRequest, status: number) => {
    expect((await POST(req)).status).toBe(status)
    expect(gemini).not.toHaveBeenCalled()
  }

  it('로그인하지 않았거나 확인할 수 없으면 제미나이를 부르지 않는다', async () => {
    signedIn.mockResolvedValue(null)
    await refused(request('POST', good), 401)
    signedIn.mockRejectedValue(new Error('db down'))
    await refused(request('POST', good), 401)
  })

  it('제미나이 키 설정이 없으면 거절한다', async () => {
    vi.stubEnv('GEMINI_API_KEY', '')
    await refused(request('POST', good), 401)
  })

  it('계정의 하루 한도를 넘었거나 셀 수 없으면 부르지 않는다', async () => {
    takeAiCall.mockResolvedValue(false)
    await refused(request('POST', good), 429)
    takeAiCall.mockRejectedValue(new Error('db down'))
    await refused(request('POST', good), 429)
  })

  it('잘못된 요청은 하루 한도를 쓰지 않는다', async () => {
    await refused(request('POST', { texts: [''] }), 400)
    expect(takeAiCall).not.toHaveBeenCalled()
  })

  it.each([
    ['4천 자가 넘는 글자', { texts: ['본문', '가'.repeat(4_001)], tags: [] }],
    ['빈 글자', { texts: ['본문', ' '], tags: [] }],
    ['문서 6개', { texts: Array(6).fill('본문'), tags: [] }],
    ['문서가 없음', { texts: [], tags: [] }],
    ['예전 모양', { text: '본문', tags: [] }],
    ['501개의 태그', { texts: ['본문'], tags: Array(501).fill('가') }],
    ['21자 태그', { texts: ['본문'], tags: ['가'.repeat(21)] }],
    ['글자가 아닌 태그', { texts: ['본문'], tags: [1] }],
    ['태그 목록이 없음', { texts: ['본문'] }],
    ['JSON이 아님', 'hello'],
    ['너무 큰 요청', { texts: ['본문'], tags: [], extra: 'x'.repeat(200_001) }],
  ])('%s은(는) 거절한다', async (_, body) => refused(request('POST', body), 400))

  it.each(['DE', 'NO', 'CH', 'GB', 'RE'])('%s에서는 거절한다', async (country) => {
    await refused(request('POST', good, { 'x-vercel-ip-country': country }), 403)
  })

  it('배포 환경에서 지역을 모르면 거절한다', async () => {
    vi.stubEnv('VERCEL', '1')
    await refused(request('POST', good), 403)
    expect((await POST(request('POST', good, { 'x-vercel-ip-country': 'KR' }))).status).toBe(200)
  })
})

describe('GET /api/tags', () => {
  const check = async (req: NextRequest) => (await (await GET(req)).json()) as unknown

  it('쓸 수 있는지와 이유를 알려 준다', async () => {
    expect(await check(request('GET'))).toEqual({ available: true, availability: 'ready' })
    expect(await check(request('GET', undefined, { 'x-vercel-ip-country': 'FR' }))).toMatchObject({ availability: 'region' })
    signedIn.mockResolvedValue(null)
    expect(await check(request('GET'))).toEqual({ available: false, availability: 'locked' })
    vi.stubEnv('GEMINI_API_KEY', '')
    expect(await check(request('GET'))).toEqual({ available: false, availability: 'off' })
  })
})

describe('POST /api/tags', () => {
  it('키는 헤더로만, 내용은 글자와 태그만 보낸다', async () => {
    const response = await POST(request('POST', { ...good, title: '비밀 제목' }))
    expect(await response.json()).toEqual({ results: [{ tags: ['통계'], summary: null }] })
    const [url, init] = gemini.mock.calls[0]
    expect(String(url)).not.toContain('fake-gemini-key')
    expect(String(init!.body)).not.toContain('비밀 제목')
    expect(gemini).toHaveBeenCalledTimes(1)
  })

  it('끊기거나 모양이 틀린 답은 no_answer다', async () => {
    gemini.mockRejectedValueOnce(new Error('timeout'))
    expect(await (await POST(request('POST', good))).json()).toEqual({ reason: 'no_answer' })
    gemini.mockResolvedValueOnce(Response.json(answer('태그는 통계입니다')))
    expect(await (await POST(request('POST', good))).json()).toEqual({ reason: 'no_answer' })
  })

  it('실패를 흉내 내되, 배포 환경에서는 무시한다', async () => {
    vi.stubEnv('AI_SIMULATE', 'daily_limit')
    const response = await POST(request('POST', good))
    expect([response.status, await response.json()]).toEqual([429, { reason: 'daily_limit' }])
    vi.stubEnv('AI_SIMULATE', 'ip_limit')
    expect(await (await POST(request('POST', good))).text()).toBe('')
    expect(gemini).not.toHaveBeenCalled()
    vi.stubEnv('VERCEL', '1')
    expect((await POST(request('POST', good, { 'x-vercel-ip-country': 'KR' }))).status).toBe(200)
  })
})

describe('AI 답 확인 (AI-05)', () => {
  const parseAll = (docs: unknown, count: number, known: string[] = []) =>
    parseAnswer(answer(JSON.stringify({ docs })), count, known)
  const parse = (value: object, known: string[] = []) => parseAll([{ id: 1, ...value }], 1, known)![0]

  it('순서가 바뀌어도 번호로 맞추고, 빠지거나 겹치거나 틀린 문서만 버린다', () => {
    const doc = (id: unknown, name: string) => ({ id, tags: [name], summary: '설명' })
    const got = (name: string) => ({ tags: [name], summary: '설명' })
    expect(parseAll([doc(3, '다'), doc(1, '가'), doc(9, '남')], 3)).toEqual([got('가'), null, got('다')])
    expect(parseAll([doc(1, '가'), doc(1, '나'), doc(2, '가,나')], 2)).toEqual([null, null])
    expect(parseAll('가', 1)).toBeNull()
  })

  it('맞는 답은 다듬고, 이미 쓰는 태그의 표기를 따른다', () => {
    expect(parse({ tags: [' #통계 ', 'ai', '통계'] }, ['AI'])).toMatchObject({ tags: ['통계', 'AI'] })
    expect(parse({ tags: [] })).toMatchObject({ tags: [] })
  })

  it('한 줄 설명은 다듬고, 비었거나 40자를 넘으면 설명만 버린다', () => {
    const summary = (value: unknown) => parse({ tags: ['가'], summary: value })
    expect(summary(' 기울기와\n결정계수 ')).toEqual({ tags: ['가'], summary: '기울기와 결정계수' })
    for (const bad of ['', '가'.repeat(41), 3, undefined]) expect(summary(bad)).toEqual({ tags: ['가'], summary: null })
  })

  it.each([
    ['4개', { tags: ['가', '나', '다', '라'] }],
    ['21자', { tags: ['가'.repeat(21)] }],
    ['글자가 아님', { tags: [1] }],
    ['빈 태그', { tags: [' '] }],
    ['쉼표', { tags: ['가,나'] }],
    ['보이지 않는 글자', { tags: ['가\u202e나'] }],
    ['다른 모양', { tags: '가' }],
  ])('%s인 답은 버린다', (_, value) => expect(parse(value)).toBeNull())

  it('중간에 끊긴 답은 버린다', () => {
    expect(parseAnswer(answer('{"docs":[{"id":1,"tags":["가"]}]}', 'MAX_TOKENS'), 1, [])).toBeNull()
    expect(parseAnswer({ promptFeedback: { blockReason: 'OTHER' } }, 1, [])).toBeNull()
  })

  it('실패 이유를 네 가지로 나눈다', () => {
    const quota = (quotaId: string) => ({ error: { details: [{ violations: [{ quotaId }] }] } })
    expect(reasonOf(429, quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier'))).toBe('daily_limit')
    expect(reasonOf(429, quota('GenerateRequestsPerMinutePerProjectPerModel-FreeTier'))).toBe('minute_limit')
    expect(reasonOf(400, { error: { message: 'User location is not supported for the API use.' } })).toBe('region')
    expect(reasonOf(503, null)).toBe('no_answer')
  })
})
