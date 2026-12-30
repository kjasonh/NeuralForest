import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryStore } from '@/lib/documents/store'
import { analyzeWithAi, importFiles } from '@/lib/import/import-files'
import { screenFiles } from '@/lib/import/files'
import { summarizeAi } from '@/lib/import/summary'
import type { Answer } from './client'
import type { TagRequest } from './contract'
import { chooseText } from './excerpt'
import { buildRequest, createTagger } from './queue'

const md = (name: string, text: string) => new File([text], name)
const quiet = { onChange: async () => {}, onFileDone: () => {} }

describe('보낼 내용', () => {
  it('문서마다 4천 자까지와 태그 목록만 담는다 (AI-01)', () => {
    const request = buildRequest([['가'.repeat(3_999), '나'.repeat(50)], ['짧은 글']], ['통계', '통계', '스무 글자가 넘는 아주 긴 태그 이름입니다요'])
    expect(Object.keys(request).sort()).toEqual(['tags', 'texts'])
    expect(request.texts.map((text) => text.length)).toEqual([4_000, 4])
    expect(request.tags).toEqual(['통계'])
    expect(chooseText(['가'.repeat(3_999) + '😀'], 4_000)).toHaveLength(3_999)
  })

  it('책은 제목, 머리말, 차례를 함께 고르고 점선과 쪽 번호는 뺀다', () => {
    const page = (word: string) => `${word} `.repeat(300)
    const book = ['회귀분석 입문', page('판권'), page('빈말'), `머 리 말\n이 책은 회귀를 다룬다. ${page('소개')}`, `차  례\n1장 단순회귀 ........ 3\n2장 다중회귀 · · · · 41\n${page('절')}`, ...Array(50).fill(page('본문'))]
    const text = chooseText(book, 4_000)
    expect(text.length).toBeLessThanOrEqual(4_000)
    expect(text).toMatch(/^회귀분석 입문/)
    expect(text).toContain('이 책은 회귀를 다룬다')
    expect(text).toMatch(/차 례\n1장 단순회귀\s+2장 다중회귀/)
  })

  it('차례가 맨 앞에 있어도 같은 글을 두 번 넣지 않는다', () => {
    const text = chooseText(['차례', ...Array.from({ length: 3_000 }, (_, i) => `낱말${i}`)], 4_000)
    const words = text.split(/\s+/).slice(0, -1)
    expect(new Set(words).size).toBe(words.length)
    expect(text.length).toBeGreaterThan(3_900)
  })
})

describe('보내는 순서와 실패 처리', () => {
  beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }))
  afterEach(() => void vi.useRealTimers())

  const each = (request: TagRequest, tag: string): Answer => ({
    results: request.texts.map(() => ({ tags: [tag], summary: null })),
  })

  /** 정해 둔 답을 차례로 돌려주고, 보낸 시각과 내용을 적습니다. */
  async function run(count: number, answers: (Answer | undefined)[]) {
    const store = createMemoryStore(async () => [])
    const sent: { at: number; request: TagRequest }[] = []
    const tag = createTagger(async (request) => {
      sent.push({ at: Date.now() - 1_000_000, request })
      return answers[sent.length - 1] ?? each(request, `태그${sent.length}`)
    })
    const files = Array.from({ length: count }, (_, i) => md(`${i}.md`, `학습 학습 학습 ${i}`))
    const { aiIds } = await importFiles(store, screenFiles(files), 'ai', quiet)
    await store.addTopics(['학습'])
    const running = analyzeWithAi(store, tag, aiIds, quiet)
    await vi.runAllTimersAsync()
    const result = await running
    return { result, sent, docs: await store.list() }
  }

  it('1분에 10번을 채우면 가장 오래된 요청이 1분을 넘길 때까지 기다린다 (AI-04)', async () => {
    const sent: number[] = []
    const tag = createTagger(async (request) => {
      sent.push(Date.now() - 1_000_000)
      await new Promise((resolve) => setTimeout(resolve, 2_000))
      return each(request, '가')
    })
    const running = (async () => {
      for (let i = 0; i < 25; i++) await tag(async () => ({ texts: ['글'], tags: [] }))
    })()
    await vi.runAllTimersAsync()
    await running
    expect(sent.slice(0, 11)).toEqual([0, 2_000, 4_000, 6_000, 8_000, 10_000, 12_000, 14_000, 16_000, 18_000, 60_000])
    for (const start of sent) expect(sent.filter((at) => at >= start && at < start + 60_000).length).toBeLessThanOrEqual(10)
  })

  it('30개를 5개씩 묶어, 쉬지 않고 여섯 번에 보낸다 (AI-04)', async () => {
    const { sent, docs } = await run(30, [])
    expect(sent.map((s) => s.at)).toEqual([0, 0, 0, 0, 0, 0])
    expect(sent.every((s) => s.request.texts.length === 5)).toBe(true)
    expect(docs.every((d) => d.status === 'done' && d.tags[0].source === 'ai')).toBe(true)
  })

  it('앞 문서에 붙은 태그와 고른 주제를 다음에 보낸다 (TG-05)', async () => {
    const { sent } = await run(6, [])
    expect(sent[1].request.tags).toEqual(['태그1', '학습'])
  })

  it('묶음이 막히면 묶음째 두 번 더, 그다음 하나씩 보내고, 그래도 없으면 간이 태그를 붙인다', async () => {
    const no: Answer = { failure: 'no_answer' }
    const { result, sent, docs } = await run(3, [no, no, no, undefined, no, undefined])
    expect(sent.map((s) => s.request.texts.length)).toEqual([3, 3, 3, 1, 1, 1])
    expect(result).toMatchObject({ failed: 1, stop: null })
    expect(docs[0].tags[0].source).toBe('ai')
    expect(docs[1].tags).toEqual([{ name: '학습', source: 'rule' }])
    expect(summarizeAi(result)[0].message).toBe('AI가 답하지 않아 문서 1개에 간이 태그를 붙였습니다')
  })

  it('잠깐 막힌 묶음은 한 번 더 보내면 된다', async () => {
    const { result, sent } = await run(3, [{ failure: 'no_answer' }])
    expect(sent.map((s) => s.at)).toEqual([0, 2_000])
    expect(sent.map((s) => s.request.texts.length)).toEqual([3, 3])
    expect(result.failed).toBe(0)
  })

  it('묶음에서 한 문서의 답만 빠지면 그 문서만 다시 보낸다', async () => {
    const got = { tags: ['가'], summary: null }
    const { result, sent } = await run(3, [{ results: [got, null, got] }])
    expect(sent.map((s) => s.request.texts.length)).toEqual([3, 1])
    expect(sent[1].request.texts[0]).toContain('학습 1')
    expect(result.failed).toBe(0)
  })

  it('분당 한도면 1분 기다렸다가 한 번 더 보낸다', async () => {
    const { result, sent } = await run(6, [{ failure: 'minute_limit' }])
    expect(sent.map((s) => s.at)).toEqual([0, 60_000, 60_000])
    expect(result.failed).toBe(0)
  })

  it.each([
    ['daily_limit', '오늘 쓸 수 있는 AI 분석을 모두 썼습니다. 간이 태그를 붙였습니다'],
    ['ip_limit', '잠시 동안 AI 분석을 쉬고 있습니다. 남은 문서에는 간이 태그를 붙였습니다'],
    ['region', '지금 접속한 지역에서는 AI 태그를 쓸 수 없습니다. 간이 태그를 붙였습니다'],
    ['denied', '로그인을 확인하지 못했습니다. 남은 문서에는 간이 태그를 붙였습니다'],
  ] as const)('%s면 더 보내지 않고 남은 문서에 간이 태그를 붙인다', async (failure, message) => {
    const { result, sent, docs } = await run(9, [undefined, { failure }])
    expect(sent).toHaveLength(2)
    expect(docs.filter((d) => d.tags[0].source === 'rule')).toHaveLength(4)
    expect(docs.every((d) => d.status === 'done')).toBe(true)
    expect(summarizeAi(result).map((n) => n.message)).toEqual([message])
  })
})

describe('AI에 보내지 않는 문서', () => {
  it('중복, 빈 글, "AI 없이 넣기"는 보낼 목록에 들어가지 않는다 (AI-06)', async () => {
    const store = createMemoryStore(async () => [])
    const files = screenFiles([md('a.md', '본문'), md('b.md', '본문'), md('c.md', '  \n')])
    expect((await importFiles(store, files, 'ai', quiet)).aiIds).toHaveLength(1)
    expect((await importFiles(store, screenFiles([md('d.md', '새 글')]), 'rule', quiet)).aiIds).toEqual([])
  })
})
