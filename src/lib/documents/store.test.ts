import { expect, it, vi } from 'vitest'
import { createMemoryStore } from './store'
import type { Doc } from './types'

const doc = (id: string, addedAt: string): Doc => ({
  id,
  title: id,
  type: 'md',
  file: '',
  hash: id,
  addedAt,
  status: 'done',
  tags: [],
  pages: [''],
  pageCount: 1, excerpt: '', summary: '', home: null, tierPick: null, hasPreview: false,
})
const older = doc('older', '2026-12-01T00:00:00Z')
const newer = doc('newer', '2026-12-02T00:00:00Z')

it('최근에 넣은 문서가 위에 온다 (FD-01)', async () => {
  const store = createMemoryStore(async () => [older])
  await store.add([newer])
  expect((await store.list()).map((d) => d.id)).toEqual(['newer', 'older'])
})

it('처음 자료를 불러오지 못하면 다음에 다시 시도한다', async () => {
  const load = vi.fn().mockRejectedValueOnce(new Error('끊김')).mockResolvedValue([older])
  const store = createMemoryStore(load)
  await expect(store.list()).rejects.toThrow('끊김')
  expect(await store.list()).toHaveLength(1)
  await store.list()
  expect(load).toHaveBeenCalledTimes(2)
})

it('분석 중에 직접 붙인 태그가 분석 뒤에도 남는다 (TG-04)', async () => {
  const store = createMemoryStore(async () => [{ ...older, status: 'analyzing' }])
  await store.addTags('older', [{ name: '통계', source: 'manual' }])
  await store.saveAnalysis('older', { pages: ['본문'], status: 'done', summary: '' }, [
    { name: '통계', source: 'ai' },
    { name: '실험설계', source: 'ai' },
  ])
  const [result] = await store.list()
  expect(result.status).toBe('done')
  expect(result.pages).toEqual(['본문'])
  expect(result.tags).toEqual([
    { name: '통계', source: 'manual' },
    { name: '실험설계', source: 'ai' },
  ])
})

it('태그를 지운다', async () => {
  const store = createMemoryStore(async () => [{ ...older, tags: [{ name: '통계', source: 'ai' }] }])
  await store.removeTag('older', '통계')
  expect((await store.list())[0].tags).toEqual([])
})

it('지운 태그를 앱이 다시 붙이지 않는다 (AI-03)', async () => {
  const store = createMemoryStore(async () => [{ ...older, tags: [{ name: '통계', source: 'ai' }] }, newer])
  await store.removeTag('older', '통계')
  await store.addTags('older', [{ name: '통계', source: 'rule' }])
  await store.saveAnalysis('older', { pages: ['본문'], status: 'done', summary: '' }, [{ name: '통계', source: 'ai' }])
  await store.addTags('newer', [{ name: '통계', source: 'rule' }])
  const [first, second] = await store.list()
  expect(second.tags).toEqual([])
  // 다른 문서에는 그대로 붙습니다.
  expect(first.tags).toHaveLength(1)
})

it('지운 태그도 직접 붙이면 다시 붙는다', async () => {
  const store = createMemoryStore(async () => [{ ...older, tags: [{ name: '통계', source: 'ai' }] }])
  await store.removeTag('older', '통계')
  await store.addTags('older', [{ name: '통계', source: 'manual' }])
  expect((await store.list())[0].tags).toEqual([{ name: '통계', source: 'manual' }])
})
