import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryStore } from '@/lib/documents/store'
import { analyzeWithAi, importFiles } from '@/lib/import/import-files'
import { screenFiles } from '@/lib/import/files'
import { summarizeAi } from '@/lib/import/summary'
import type { Answer } from './client'
import type { TagRequest } from './contract'
import { buildRequest, createTagger } from './queue'

const md = (name: string, text: string) => new File([text], name)
const quiet = { onChange: async () => {}, onFileDone: () => {} }

describe('보낼 내용', () => {
  it('앞부분 1만 자와 태그 목록만 담는다 (AI-01)', () => {
    const request = buildRequest(['가'.repeat(9_999), '나'.repeat(50)], ['통계', '통계', '스무 글자가 넘는 아주 긴 태그 이름입니다요'])
    expect(Object.keys(request).sort()).toEqual(['tags', 'text'])
    expect(request.text).toHaveLength(10_000)
    expect(request.tags).toEqual(['통계'])
    expect(buildRequest(['가'.repeat(9_999) + '😀'], []).text).toHaveLength(9_999)
  })
})

describe('보내는 순서와 실패 처리', () => {
  beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }))
  afterEach(() => void vi.useRealTimers())

  /** 정해 둔 답을 차례로 돌려주고, 보낸 시각과 내용을 적습니다. */
  async function run(count: number, answers: (Answer | undefined)[]) {
    const store = createMemoryStore(async () => [])
    const sent: { at: number; request: TagRequest }[] = []
    const tag = createTagger(async (request) => {
      sent.push({ at: Date.now() - 1_000_000, request })
      return answers[sent.length - 1] ?? { tags: [`태그${sent.length}`] }
    })
    const files = Array.from({ length: count }, (_, i) => md(`${i}.md`, `학습 학습 학습 ${i}`))
    const { aiIds } = await importFiles(store, screenFiles(files), 'ai', quiet)
    await store.addTopics(['학습'])
    const running = analyzeWithAi(store, tag, aiIds, quiet)
    await vi.runAllTimersAsync()
    const result = await running
    return { result, sent, docs: await store.list() }
  }

  it('30개를 6초 간격으로 보내 약 3분에 끝낸다 (AI-04)', async () => {
    const { sent, docs } = await run(30, [])
    expect(sent.map((s) => s.at)).toEqual(Array.from({ length: 30 }, (_, i) => i * 6_000))
    expect(docs.every((d) => d.status === 'done' && d.tags[0].source === 'ai')).toBe(true)
  })

  it('앞 문서에 붙은 태그와 고른 주제를 다음에 보낸다 (TG-05)', async () => {
    const { sent } = await run(2, [])
    expect(sent[1].request.tags).toEqual(['태그1', '학습'])
  })

  it('답이 없으면 한 번 더 보내고, 그래도 없으면 간이 태그를 붙인다', async () => {
    const no: Answer = { failure: 'no_answer' }
    const { result, sent, docs } = await run(3, [no, undefined, no, no])
    expect(sent).toHaveLength(5)
    expect(result).toMatchObject({ failed: 1, stop: null })
    expect(docs[0].tags[0].source).toBe('ai')
    expect(docs[1].tags).toEqual([{ name: '학습', source: 'rule' }])
    expect(summarizeAi(result)[0].message).toBe('AI가 답하지 않아 문서 1개에 간이 태그를 붙였습니다')
  })

  it('분당 한도면 1분 기다렸다가 한 번 더 보낸다', async () => {
    const { result, sent } = await run(2, [{ failure: 'minute_limit' }])
    expect(sent.map((s) => s.at)).toEqual([0, 60_000, 66_000])
    expect(result.failed).toBe(0)
  })

  it.each([
    ['daily_limit', '오늘 쓸 수 있는 AI 분석을 모두 썼습니다. 간이 태그를 붙였습니다'],
    ['ip_limit', '잠시 동안 AI 분석을 쉬고 있습니다. 남은 문서에는 간이 태그를 붙였습니다'],
    ['region', '지금 접속한 지역에서는 AI 태그를 쓸 수 없습니다. 간이 태그를 붙였습니다'],
    ['denied', '접근 키를 확인하지 못했습니다. 남은 문서에는 간이 태그를 붙였습니다'],
  ] as const)('%s면 더 보내지 않고 남은 문서에 간이 태그를 붙인다', async (failure, message) => {
    const { result, sent, docs } = await run(5, [undefined, { failure }])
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
