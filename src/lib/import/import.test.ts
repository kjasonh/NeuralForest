import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { GlobalWorkerOptions } from 'pdfjs-dist'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildLinks } from '@/lib/documents/rules'
import { createMemoryStore, SaveError } from '@/lib/documents/store'
import type { Doc } from '@/lib/documents/types'
import { screenFiles, titleOf } from './files'
import { applyTopics, importFiles } from './import-files'
import { joinPieces, openFile, sha256 } from './read'
import { matchRuleTags, suggestTopics } from './rule-tags'
import { summarizeImport } from './summary'

beforeAll(() => {
  GlobalWorkerOptions.workerSrc = pathToFileURL('node_modules/pdfjs-dist/build/pdf.worker.min.mjs').href
})

const sized = (name: string, bytes: number) => {
  const file = new File([], name)
  Object.defineProperty(file, 'size', { value: bytes })
  return file
}
const md = (name: string, text: string) => new File([text], name)
const MB = 1024 * 1024
const quiet = { onChange: async () => {}, onFileDone: () => {} }
const bytesOf = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer

describe('여러 파일을 함께 읽기', () => {
  const slow = (name: string, text: string, ms: number) => {
    const file = new File([text], name)
    file.arrayBuffer = async () => {
      await new Promise((resolve) => setTimeout(resolve, ms))
      return new TextEncoder().encode(text).buffer as ArrayBuffer
    }
    return file
  }

  it('늦게 읽힌 파일이 있어도 순서와 중복 판정은 고른 순서를 따른다', async () => {
    const store = createMemoryStore(async () => [])
    const files = [slow('처음.md', '같은 글', 60), slow('나중.md', '같은 글', 0), slow('끝.md', '다른 글', 5)]
    const result = await importFiles(store, screenFiles(files), 'rule', quiet)
    expect(result).toMatchObject({ added: 2, duplicates: 1 })
    expect((await store.list()).map((d) => d.title)).toEqual(['처음', '끝'])
  })

  it('저장도 3개까지 함께 하고, 하나가 실패해도 나머지는 저장한다', async () => {
    const store = createMemoryStore(async () => [])
    let saving = 0
    let most = 0
    const persist = store.persist
    store.persist = async (docId, input) => {
      most = Math.max(most, ++saving)
      await new Promise((resolve) => setTimeout(resolve, 10))
      saving--
      if (input.file.name === '1.md') throw new SaveError('failed')
      return persist(docId, input)
    }
    const files = Array.from({ length: 7 }, (_, i) => slow(`${i}.md`, `글 ${i}`, 1))
    const result = await importFiles(store, screenFiles(files), 'rule', quiet)
    expect([result.added, result.unsaved.map((job) => job.title), most]).toEqual([6, ['1'], 3])
    expect((await store.list()).map((d) => d.title)).toEqual(['0', '1', '2', '3', '4', '5', '6'])
  })

  it('5개가 모이면 AI에 먼저 넘기고, 한 번에 3개까지만 읽는다', async () => {
    let reading = 0
    let most = 0
    const files = Array.from({ length: 7 }, (_, i) => {
      const file = slow(`${i}.md`, `글 ${i}`, 5)
      const read = file.arrayBuffer
      file.arrayBuffer = async () => {
        most = Math.max(most, ++reading)
        return read().finally(() => reading--)
      }
      return file
    })
    const ready: string[][] = []
    const store = createMemoryStore(async () => [])
    const { aiIds } = await importFiles(store, screenFiles(files), 'ai', { ...quiet, onAiReady: (ids) => void ready.push(ids) })
    expect([ready.map((ids) => ids.length), aiIds.length, most]).toEqual([[5], 2, 3])
  })
})

describe('파일 거르기', () => {
  it('PDF와 MD만 받고 대소문자를 가리지 않는다 (IN-01)', () => {
    const { accepted, excluded } = screenFiles(['a.pdf', 'b.MD', 'c.pptx', 'md', '.DS_Store'].map((n) => sized(n, 1)))
    expect(accepted.map((f) => f.name)).toEqual(['a.pdf', 'b.MD'])
    expect(excluded.every((f) => f.reason === 'unsupported')).toBe(true)
  })

  it('35개 중 1개가 100MB를 넘으면 30개를 넣고 5개를 뺀다 (IN-02)', () => {
    const files = Array.from({ length: 35 }, (_, i) => sized(`${i}.pdf`, i === 3 ? 100 * MB + 1 : 100 * MB))
    const result = screenFiles(files)
    expect(result.accepted).toHaveLength(30)
    expect(summarizeImport({ added: 30, duplicates: 0, excluded: result.excluded, unreadable: [] }).message).toBe(
      '새 문서 30개 추가, 100MB가 넘는 파일 1개 제외, 30개를 넘은 파일 4개 제외',
    )
  })

  it('제목은 확장자를 뺀 이름이고, 나뉜 한글을 합친다 (IN-06)', () => {
    expect(titleOf('회귀분석 v1.2.pdf')).toBe('회귀분석 v1.2')
    expect(titleOf('형법.md'.normalize('NFD'))).toBe('형법')
  })
})

describe('결과 문구 (PRD 8장)', () => {
  it('중복과 지원하지 않는 파일을 센다', () => {
    const excluded = ['a.pptx', 'b.jpg'].map((name) => ({ name, reason: 'unsupported' as const }))
    expect(summarizeImport({ added: 3, duplicates: 1, excluded, unreadable: [] })).toMatchObject({
      tone: 'done',
      message: '새 문서 3개 추가, 중복 1개 건너뜀, 지원하지 않는 파일 2개 제외',
    })
    expect(summarizeImport({ added: 0, duplicates: 0, excluded, unreadable: [] }).message).toBe(
      '지원하지 않는 파일 2개 제외',
    )
  })

  it('읽을 수 없는 파일은 이유를 적는다', () => {
    const unreadable = [{ name: '연구노트.pdf', reason: 'password' as const }]
    expect(summarizeImport({ added: 2, duplicates: 0, excluded: [], unreadable })).toEqual({
      tone: 'warn',
      message: '새 문서 2개 추가, 읽을 수 없는 파일 1개 제외',
      details: ['연구노트.pdf: 암호가 걸려 있습니다'],
    })
  })
})

describe('파일 읽기', () => {
  const sample = async (name: string) => new Uint8Array(await readFile(`public/samples/${name}`)).buffer as ArrayBuffer

  it('한글 PDF의 글자를 쪽별로 뽑는다', async () => {
    const pages = await (await openFile('a.pdf', await sample('회귀분석 한 장 요약.pdf'))).readPages()
    expect(pages).toHaveLength(1)
    expect(pages[0]).toContain('남은 오차가 한쪽으로 치우치지 않았는지')
  })

  it('스캔 PDF는 글자가 없다', async () => {
    const pages = await (await openFile('a.pdf', await sample('손글씨 강의 필기 (스캔).pdf'))).readPages()
    expect(pages).toEqual([''])
  })

  it('깨진 PDF, 빈 파일, 글자가 아닌 MD를 구분한다 (IN-07)', async () => {
    await expect(openFile('a.pdf', bytesOf('PDF가 아님'))).rejects.toMatchObject({ reason: 'broken' })
    await expect(openFile('a.md', new ArrayBuffer(0))).rejects.toMatchObject({ reason: 'empty' })
    await expect(openFile('a.md', new Uint8Array([0, 1, 2, 0]).buffer)).rejects.toMatchObject({ reason: 'broken' })
  })

  it('UTF-8이 아닌 예전 한글 MD도 읽는다', async () => {
    const bytes = new Uint8Array([0xc7, 0xfc, 0xb9, 0xfd]).buffer
    expect(await (await openFile('a.md', bytes)).readPages()).toEqual(['형법'])
  })

  it('줄 끝을 나누고 글자가 아닌 항목은 건너뛴다', () => {
    expect(joinPieces([{ str: '가', hasEOL: true }, { type: 'mark' }, { str: '나\0', hasEOL: false }])).toBe('가\n나')
  })

  it('고유값은 SHA-256이다', async () => {
    expect(await sha256(bytesOf('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})

describe('간이 태그', () => {
  it('본문에 2번만 나오면 붙지 않고 3번이면 붙는다 (RT-01)', () => {
    expect(matchRuleTags('메모', ['통계 통계'], ['통계'])).toEqual([])
    expect(matchRuleTags('메모', ['통계 통계', '통계'], ['통계'])).toEqual(['통계'])
    expect(matchRuleTags('통계 메모', [''], ['통계'])).toEqual(['통계'])
  })

  it('파일 이름에 나온 태그, 본문에 많이 나온 순서로 3개만 붙는다 (RT-02)', () => {
    const body = '통계 '.repeat(3) + '실험 '.repeat(5) + '기억 '.repeat(4)
    expect(matchRuleTags('학습법 정리', [body], ['통계', '기억', '학습법', '실험'])).toEqual(['학습법', '실험', '기억'])
  })

  it('한 글자 태그는 붙이지 않는다 (RT-03)', () => {
    expect(matchRuleTags('방법', ['방법 방법 방법'], ['법'])).toEqual([])
  })

  it('영문 태그는 낱말일 때만 세고, 한글 조사는 허용한다', () => {
    expect(matchRuleTags('m', ['He said it. Said again, said.'], ['AI'])).toEqual([])
    expect(matchRuleTags('m', ['AI는 ai가 (AI)'], ['AI'])).toEqual(['AI'])
  })

  it('자주 나온 단어에서 조사를 떼고, 붙을 수 있는 단어만 보여 준다 (RT-04)', () => {
    const words = suggestTopics([
      { title: '형법 총론', pages: ['형법은 범죄를 정한다. 형법의 판례와 형법을 본다. 고양이 고양이가 고양이'] },
      { title: '판례 메모', pages: ['판례를 읽고 판례가 형법에 맞는지 본다. 그리고 그리고 그리고'] },
    ])
    expect(words.slice(0, 2).sort()).toEqual(['판례', '형법'])
    expect(words).toContain('고양이')
    expect(words).not.toContain('그리고')
    expect(words).not.toContain('범죄')
  })

  it('문서가 많으면 거의 모든 문서에 나오는 단어를 뒤로 보낸다 (RT-04)', () => {
    const docs = Array.from({ length: 10 }, (_, i) => ({
      title: `메모 ${i}`,
      pages: ['시스템 '.repeat(8) + (i < 3 ? '형태론 '.repeat(6) : '')],
    }))
    expect(suggestTopics(docs)[0]).toBe('형태론')
    // 문서가 적으면 모두에 나오는 단어가 먼저입니다.
    expect(suggestTopics(docs.slice(0, 3))[0]).toBe('시스템')
  })
})

describe('영문 주제', () => {
  it('단수형과 복수형을 함께 보여 주지 않는다', () => {
    const words = suggestTopics([{ title: 'm', pages: ['vector '.repeat(5) + 'vectors '.repeat(4) + 'matrix '.repeat(3)] }])
    expect(words).toEqual(['vector', 'matrix'])
  })
})

describe('문서 넣기', () => {
  const law = [
    md('형법 총론.md', '형법은 범죄와 벌을 정한다'),
    md('정당방위.md', '형법 제21조. 형법에서 말하는 정당방위. 형법의 예외'),
    md('고의와 과실.md', '형법의 고의, 형법의 과실, 형법의 책임'),
  ]

  it('내용이 같으면 이름이 달라도, 같은 묶음 안에서도 건너뛴다 (IN-03)', async () => {
    const store = createMemoryStore(async () => [])
    const files = [md('a.md', '같음'), md('b.md', '같음'), md('a.md', '다름')]
    const first = await importFiles(store, screenFiles(files), 'rule', quiet)
    expect(first).toMatchObject({ added: 2, duplicates: 1 })
    expect(await importFiles(store, screenFiles(files), 'rule', quiet)).toMatchObject({ added: 0, duplicates: 3 })
    expect(await store.list()).toHaveLength(2)
  })

  it('깨진 파일이 섞여 있어도 나머지는 들어간다 (IN-07)', async () => {
    const store = createMemoryStore(async () => [])
    let done = 0
    const files = [md('x.pdf', '깨짐'), law[0]]
    const result = await importFiles(store, screenFiles(files), 'rule', { ...quiet, onFileDone: () => done++ })
    expect(result).toMatchObject({ added: 1, unreadable: [{ name: 'x.pdf', reason: 'broken' }] })
    expect(done).toBe(2)
  })

  it('글자를 뽑는 동안에도 목록에 보인다 (IN-06)', async () => {
    const store = createMemoryStore(async () => [])
    const seen: Doc['status'][] = []
    await importFiles(store, screenFiles([law[0]]), 'rule', { ...quiet, onChange: async () => void seen.push((await store.list())[0].status) })
    expect(seen).toEqual(['analyzing', 'done'])
  })

  it('지금 쓰는 태그가 새 문서에 붙는다', async () => {
    const store = createMemoryStore(async () => [])
    await importFiles(store, screenFiles([law[0]]), 'rule', quiet)
    await store.addTags((await store.list())[0].id, [{ name: '형법', source: 'manual' }])
    await importFiles(store, screenFiles([law[1]]), 'rule', quiet)
    expect((await store.list())[0].tags).toEqual([{ name: '형법', source: 'rule' }])
  })

  it('"형법"을 고르면 세 문서가 이어지고, 뒤에 넣는 문서에도 붙는다 (RT-05)', async () => {
    const store = createMemoryStore(async () => [])
    const { ruleIds } = await importFiles(store, screenFiles(law), 'rule', quiet)
    expect((await store.list()).every((d) => d.tags.length === 0)).toBe(true)
    await store.addTopics(['형법'])
    expect(await applyTopics(store, ['형법'], ruleIds)).toBe(3)
    expect(buildLinks(await store.list())).toHaveLength(3)
    await importFiles(store, screenFiles([md('형법 각론.md', '새 문서')]), 'rule', quiet)
    expect((await store.list()).filter((d) => d.tags.some((t) => t.name === '형법'))).toHaveLength(4)
  })
})
