import { readFile } from 'node:fs/promises'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  buildLinks,
  filterDocs,
  findSnippet,
  getRelated,
  getTagCounts,
  isScanned,
  mergeTags,
  parseTagInput,
  sortByAddedAt,
} from './rules'
import { loadSamples } from './samples'
import type { Doc } from './types'

let docs: Doc[]

beforeAll(async () => {
  // 실제 샘플 파일을 읽습니다.
  vi.stubGlobal('fetch', async (url: string) => new Response(await readFile(`public${decodeURIComponent(url)}`)))
  docs = sortByAddedAt(await loadSamples())
})
afterAll(() => vi.unstubAllGlobals())

const numbers = (list: Doc[]) => list.map((d) => Number(d.id.replace('doc-', '')))

describe('연결과 관련 문서', () => {
  it('샘플의 선은 16개다 (GR-01)', () => {
    expect(buildLinks(docs)).toHaveLength(16)
  })

  it('스캔 문서를 뺀 12개가 하나로 이어진다 (GR-01)', () => {
    const links = buildLinks(docs)
    const reached = new Set(['doc-1'])
    for (let i = 0; i < docs.length; i++) {
      for (const { source, target } of links) {
        if (reached.has(source)) reached.add(target)
        if (reached.has(target)) reached.add(source)
      }
    }
    expect(reached.size).toBe(12)
    expect(reached.has('doc-13')).toBe(false)
  })

  it('12번의 관련 문서는 6, 1, 5, 7, 11번 순서다 (GR-06)', () => {
    expect(numbers(getRelated(docs, 'doc-12').map((r) => r.doc))).toEqual([6, 1, 5, 7, 11])
  })

  it('겹치는 수가 같으면 번호가 아니라 목록 순서를 따른다 (GR-06)', () => {
    const reversed = [...docs].reverse()
    expect(numbers(getRelated(reversed, 'doc-12').map((r) => r.doc))).toEqual([6, 11, 7, 5, 1])
  })
})

describe('찾기', () => {
  it('고른 태그를 모두 가진 문서만 남긴다 (FD-03)', () => {
    expect(numbers(filterDocs(docs, '', ['통계', '실험설계']))).toEqual([6, 12])
  })

  it('제목, 태그, 본문에서 찾는다', () => {
    expect(numbers(filterDocs(docs, '신경망 기초', []))).toEqual([2])
    expect(numbers(filterDocs(docs, '학습법', []))).toEqual([10, 11])
    expect(numbers(filterDocs(docs, '과적합', []))).toEqual([2])
  })

  it('영문 대소문자를 구분하지 않는다 (FD-02)', () => {
    const doc: Doc = { ...docs[0], title: 'Deep Learning' }
    expect(filterDocs([doc], 'deep LEARN', [])).toHaveLength(1)
  })

  it('본문에서 찾은 곳의 앞뒤 글을 보여 준다', () => {
    const doc = docs.find((d) => d.id === 'doc-2')!
    expect(findSnippet(doc, '과적합')?.match).toBe('과적합')
    expect(findSnippet(doc, '없는단어')).toBeNull()
  })

  it('태그는 문서 수가 많은 순서다 (FD-07)', () => {
    expect(getTagCounts(docs)[0]).toEqual({ name: '통계', count: 4 })
  })
})

describe('스캔 문서 (FD-06)', () => {
  it('쪽당 평균 20자보다 적은 PDF만 스캔 문서로 본다', () => {
    expect(isScanned('pdf', ['가'.repeat(19)])).toBe(true)
    expect(isScanned('pdf', ['가'.repeat(20)])).toBe(false)
    expect(isScanned('pdf', ['가'.repeat(39), ''])).toBe(true)
    expect(isScanned('pdf', ['가'.repeat(40), ''])).toBe(false)
    expect(isScanned('pdf', [])).toBe(true)
  })

  it('공백은 글자로 세지 않고, 짧은 MD는 스캔 문서가 아니다', () => {
    expect(isScanned('pdf', [' \n'.repeat(50)])).toBe(true)
    expect(isScanned('md', ['짧은 메모'])).toBe(false)
  })
})

describe('태그', () => {
  it('같은 이름은 하나만 남는다 (TG-02)', () => {
    const merged = mergeTags(
      [{ name: '통계', source: 'ai' }],
      [
        { name: '통계', source: 'manual' },
        { name: '형법', source: 'manual' },
        { name: '형법', source: 'manual' },
      ],
    )
    expect(merged).toEqual([
      { name: '통계', source: 'ai' },
      { name: '형법', source: 'manual' },
    ])
  })

  it('쉼표로 나누고, # 표시와 빈 이름을 빼고, 20자까지만 쓴다', () => {
    expect(parseTagInput(' #통계, ,실험설계 ,' + '가'.repeat(25))).toEqual(['통계', '실험설계', '가'.repeat(20)])
  })
})
