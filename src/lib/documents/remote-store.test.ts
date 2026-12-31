import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyTopics, importFiles, resumeAnalysis, retrySaves } from '@/lib/import/import-files'
import { downloadOriginal, DriveError, findOriginal, trashOriginal, uploadOriginal } from '@/lib/drive/client'
import { MAX_BYTES, screenFiles } from '@/lib/import/files'
import { toDriveFile } from '@/lib/drive/picker'
import { createRemoteStore, splitPages, type ServerLibrary } from './remote-store'
import type { Doc, Tag } from './types'

vi.mock('@/lib/drive/client', async (original) => ({
  ...(await original<typeof import('@/lib/drive/client')>()),
  uploadOriginal: vi.fn(),
  findOriginal: vi.fn(),
  downloadOriginal: vi.fn(),
  trashOriginal: vi.fn(async () => {}),
}))

/** 서버를 흉내 냅니다. fail에 맞는 요청은 실패합니다. */
let calls: { method: string; path: string; body: Record<string, unknown> }[]
let library: { docs: object[]; packs: object[]; topics: object }
let fail: (method: string, path: string) => number | undefined

const quiet = { onChange: async () => {}, onFileDone: () => {} }
const md = (name: string, text: string) => new File([text], name)
const law = '형법 형법 형법'

beforeEach(() => {
  calls = []
  library = { docs: [], packs: [], topics: { names: ['형법'], asked: true } }
  fail = () => undefined
  vi.mocked(uploadOriginal).mockReset().mockResolvedValue('drive-file-1')
  vi.mocked(findOriginal).mockReset().mockResolvedValue(null)
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const path = url.replace('/api/', '')
    const body = JSON.parse((init.body as string) ?? '{}') as Record<string, unknown>
    calls.push({ method: init.method!, path, body })
    const status = fail(init.method!, path)
    if (status) return Response.json({ error: status === 409 ? 'duplicate' : 'failed' }, { status })
    if (path === 'library') return Response.json(library)
    if (path === 'documents') return Response.json({ state: 'created', id: body.id, driveFileId: null })
    if (init.method === 'DELETE') return Response.json({ driveFileId: 'drive-file-1' })
    if (path.endsWith('/pages') && init.method === 'GET') return Response.json({ pages: [law] })
    return Response.json({ tags: (body.tags as Tag[]) ?? [] })
  })
})
afterEach(() => vi.unstubAllGlobals())

const sent = (method: string, end: string) => calls.filter((c) => c.method === method && c.path.endsWith(end))

describe('열기', () => {
  it('이미 받은 보관함이 있으면 다시 요청하지 않는다', async () => {
    const doc = { id: 'a', title: '형법', tags: [], saved: false }
    const received = { ...library, docs: [doc] } as unknown as ServerLibrary
    const store = createRemoteStore('', received)
    expect(await store.list()).toMatchObject([{ id: 'a', unsaved: true, pages: [] }])
    expect((await store.getTopics()).names).toEqual(['형법'])
    expect(calls).toEqual([])
  })
})

describe('저장', () => {
  it('자리, 원본, 글자, 태그 순서로 저장한다', async () => {
    const store = createRemoteStore()
    const result = await importFiles(store, screenFiles([md('a.md', law)]), 'rule', quiet)
    expect(result).toMatchObject({ added: 1, unsaved: [], interrupted: 0 })
    expect(calls.map((c) => c.path.split('/').at(-1))).toEqual(['library', 'documents', 'original', 'pages', 'analysis'])
    expect(sent('PUT', 'analysis')[0].body).toEqual({
      status: 'done',
      tags: [{ name: '형법', source: 'rule' }],
      summary: law,
    })
    expect((await store.list())[0]).toMatchObject({ unsaved: false, driveFileId: 'drive-file-1', mode: 'rule' })
  })

  it('한 문서가 실패해도 나머지를 저장하고, 실패한 문서는 AI에 보내지 않는다 (ST-08)', async () => {
    vi.mocked(uploadOriginal).mockRejectedValueOnce(new DriveError('disconnected'))
    const store = createRemoteStore()
    const result = await importFiles(store, screenFiles([md('a.md', law), md('b.md', '통계')]), 'ai', quiet)
    expect(result.added).toBe(1)
    expect(result.aiIds).toHaveLength(1)
    expect(result.unsaved).toMatchObject([{ title: 'a', reason: 'disconnected', mode: 'ai' }])
    const failed = (await store.list()).find((d) => d.title === 'a')
    expect(failed?.unsaved).toBe(true)
    expect(result.aiIds).not.toContain(failed?.id)

    const again = await retrySaves(store, result.unsaved, quiet)
    expect(again).toMatchObject({ added: 1, unsaved: [], aiIds: [failed?.id] })
    expect((await store.list()).every((d) => !d.unsaved)).toBe(true)
  })

  it('저장하지 못한 파일을 다시 넣으면 중복으로 보지 않고 같은 자리에 저장한다', async () => {
    vi.mocked(uploadOriginal).mockRejectedValueOnce(new DriveError('failed'))
    const store = createRemoteStore()
    const files = screenFiles([md('a.md', law)])
    await importFiles(store, files, 'rule', quiet)
    expect(await importFiles(store, files, 'rule', quiet)).toMatchObject({ added: 1, duplicates: 0 })
    expect(await store.list()).toHaveLength(1)
    expect(await importFiles(store, files, 'rule', quiet)).toMatchObject({ added: 0, duplicates: 1 })
  })

  it('다른 창에서 먼저 넣은 문서는 중복으로 세고 목록에서 뺀다', async () => {
    fail = (method, path) => (method === 'POST' && path === 'documents' ? 409 : undefined)
    const store = createRemoteStore()
    expect(await importFiles(store, screenFiles([md('a.md', law)]), 'rule', quiet)).toMatchObject({
      added: 0,
      duplicates: 1,
      unsaved: [],
    })
    expect(await store.list()).toEqual([])
  })

  it('저장이 끝나기 전에 직접 붙인 태그도 저장한다', async () => {
    const store = createRemoteStore()
    let tagged = false
    const onChange = async () => {
      if (tagged) return
      tagged = true
      await store.addTags((await store.list())[0].id, [{ name: '시험', source: 'manual' }])
    }
    await importFiles(store, screenFiles([md('a.md', '통계')]), 'rule', { ...quiet, onChange })
    expect(sent('POST', '/tags').map((c) => c.body)).toEqual([{ tags: [{ name: '시험', source: 'manual' }] }])
  })

  it('태그를 저장하지 못해도 남은 파일은 계속 저장한다', async () => {
    let first = true
    fail = (_, path) => {
      if (!path.endsWith('analysis') || !first) return undefined
      first = false
      return 500
    }
    const store = createRemoteStore()
    const result = await importFiles(store, screenFiles([md('a.md', law), md('b.md', '통계')]), 'rule', quiet)
    expect(result).toMatchObject({ added: 2, interrupted: 1 })
    expect((await store.list()).map((d) => d.status)).toEqual(['analyzing', 'done'])
  })
})

describe('지우기 (ST-05)', () => {
  it('드라이브의 원본은 고른 때만 휴지통으로 옮긴다', async () => {
    const store = createRemoteStore()
    await importFiles(store, screenFiles([md('a.md', law), md('b.md', '통계')]), 'rule', quiet)
    const [a, b] = await store.list()
    vi.mocked(trashOriginal).mockClear()
    await store.remove(a.id, false)
    expect(trashOriginal).not.toHaveBeenCalled()
    vi.mocked(trashOriginal).mockRejectedValueOnce(new DriveError('failed'))
    expect(await store.remove(b.id, true)).toEqual({ originalTrashed: false })
    expect(trashOriginal).toHaveBeenCalledTimes(1)
    expect(await store.list()).toEqual([])
  })
})

describe('드라이브에서 넣기 (IN-09)', () => {
  const picked = (n: number, size = 10) => ({ driveFileId: `picked-file-${n}`, name: `고른 문서 ${n}.md`, size })

  it('올리지 않고 연결하며, 지울 때도 원본을 건드리지 않는다', async () => {
    vi.mocked(downloadOriginal).mockResolvedValueOnce(new Blob([law]))
    vi.mocked(uploadOriginal).mockClear()
    vi.mocked(trashOriginal).mockClear()
    const store = createRemoteStore()
    expect(await importFiles(store, screenFiles([picked(1)]), 'rule', quiet)).toMatchObject({ added: 1, unsaved: [] })
    expect(uploadOriginal).not.toHaveBeenCalled()
    expect(sent('PUT', 'original')[0].body).toEqual({ driveFileId: 'picked-file-1', linked: true })
    const [doc] = await store.list()
    expect(doc).toMatchObject({ title: '고른 문서 1', driveLinked: true })
    await store.remove(doc.id, true)
    expect(trashOriginal).not.toHaveBeenCalled()
  })

  it('받지 못한 파일은 이유를 알리고 나머지는 넣는다', async () => {
    vi.mocked(downloadOriginal)
      .mockRejectedValueOnce(new DriveError('failed'))
      .mockRejectedValueOnce(new DriveError('disconnected'))
      .mockResolvedValueOnce(new Blob([new Uint8Array(MAX_BYTES + 1)]))
      .mockResolvedValueOnce(new Blob([law]))
    const files = screenFiles([picked(1), picked(2), picked(3, 0), picked(4)])
    const result = await importFiles(createRemoteStore(), files, 'rule', quiet)
    expect(result.unreadable.map((f) => f.reason)).toEqual(['drive', 'disconnected'])
    expect(result.excluded).toEqual([{ name: '고른 문서 3.md', reason: 'too_large' }])
    expect(result.added).toBe(1)
  })

  it('이미 연결한 파일은 30개에 넣지 않고 건너뛴다', () => {
    const files = Array.from({ length: 32 }, (_, n) => picked(n))
    const { accepted, excluded } = screenFiles(files, new Set(['picked-file-0', 'picked-file-1']))
    expect(accepted).toHaveLength(30)
    expect(excluded.map((f) => f.reason)).toEqual(['duplicate', 'duplicate'])
  })

  it('선택 창이 준 이름과 형식을 맞춘다', () => {
    const named = (name: string, mimeType: string) => toDriveFile({ id: 'x', name, mimeType, sizeBytes: '7' })
    expect(named('논문', 'application/pdf')).toEqual({ driveFileId: 'x', name: '논문.pdf', size: 7 })
    expect(named('메모.md', 'application/octet-stream').name).toBe('메모.md')
    expect(screenFiles([named('보고서.pdf', 'application/vnd.google-apps.document')]).accepted).toEqual([])
  })
})

describe('이어서 분석', () => {
  const saved = (id: string, mode: string, extra = {}) => ({
    id,
    title: id,
    type: 'md',
    hash: id,
    driveFileId: 'drive-file-1',
    addedAt: '2026-01-01T00:00:00.000Z',
    status: 'analyzing',
    mode,
    saved: true,
    tags: [],
    ...extra,
  })

  it('"AI 없이 넣기"로 넣은 문서는 AI로 넘기지 않는다', async () => {
    library.docs = [saved('a', 'ai'), saved('b', 'rule'), saved('c', 'ai', { saved: false }), saved('d', 'ai', { status: 'done' })]
    const store = createRemoteStore()
    expect(await resumeAnalysis(store, quiet)).toEqual({ aiIds: ['a'], ruleIds: ['b'], interrupted: 0 })
    const byId = Object.fromEntries((await store.list()).map((d: Doc) => [d.id, d]))
    expect(byId.b.status).toBe('done')
    expect(byId.c.unsaved).toBe(true)
  })
})

describe('splitPages', () => {
  it('큰 글은 크기에 맞춰 나누고 쪽 번호를 지킨다', () => {
    const chunks = splitPages(['가'.repeat(30), '나'.repeat(30), '다'], 200)
    expect(chunks.map((chunk) => chunk.map((page) => page.no))).toEqual([[1], [2, 3]])
  })
  it('한 쪽이 너무 크면 저장할 수 없다', () => {
    expect(() => splitPages(['가'.repeat(100)], 200)).toThrow('too_long')
  })
})

describe('또 넣기와 지우고 다시 넣기 (IN-03, ST-03)', () => {
  const picked = (driveFileId: string) => ({ driveFileId, name: 'a.md', size: 10 })
  const addOne = async () => {
    const store = createRemoteStore()
    await importFiles(store, screenFiles([md('a.md', law)]), 'rule', quiet)
    vi.mocked(uploadOriginal).mockClear()
    return { store, first: (await store.list())[0] }
  }

  it('이미 넣은 내용은 PC에서든 드라이브에서든 올리지도 AI에 보내지도 않는다', async () => {
    const { store } = await addOne()
    calls = []
    vi.mocked(downloadOriginal).mockResolvedValueOnce(new Blob([law]))
    for (const file of [md('다른 이름.md', law), picked('copy-of-file')]) {
      expect(await importFiles(store, screenFiles([file]), 'ai', quiet)).toMatchObject({ added: 0, duplicates: 1, aiIds: [] })
    }
    expect(uploadOriginal).not.toHaveBeenCalled()
    expect(calls).toEqual([])
    expect(await store.list()).toHaveLength(1)
  })

  it('지우고 다시 넣으면 새 문서가 되고, 드라이브에 남은 원본을 그대로 쓴다', async () => {
    const { store, first } = await addOne()
    await store.remove(first.id, false)
    vi.mocked(findOriginal).mockResolvedValue({ id: 'drive-file-1', byApp: true })
    expect(await importFiles(store, screenFiles([md('a.md', law)]), 'rule', quiet)).toMatchObject({ added: 1, duplicates: 0 })
    const [again] = await store.list()
    expect(again).toMatchObject({ driveFileId: 'drive-file-1', driveLinked: false })
    expect(again.id).not.toBe(first.id)
    expect(uploadOriginal).not.toHaveBeenCalled()
  })

  it('앱이 올렸는지 모르는 원본은 연결만 하고 휴지통으로 옮기지 않는다', async () => {
    vi.mocked(findOriginal).mockResolvedValue({ id: 'old-file-id', byApp: false })
    vi.mocked(trashOriginal).mockClear()
    const { store, first } = await addOne()
    expect(first).toMatchObject({ driveFileId: 'old-file-id', driveLinked: true })
    await store.remove(first.id, true)
    expect(trashOriginal).not.toHaveBeenCalled()
  })

  it('원본을 휴지통으로 옮겼으면 다시 올린다', async () => {
    const { store, first } = await addOne()
    await store.remove(first.id, true)
    await importFiles(store, screenFiles([md('a.md', law)]), 'rule', quiet)
    expect(uploadOriginal).toHaveBeenCalledTimes(1)
  })

  it('드라이브에서 고른 파일은 찾아보지 않고 그 파일에 연결한다', async () => {
    vi.mocked(downloadOriginal).mockResolvedValueOnce(new Blob([law]))
    const store = createRemoteStore()
    await importFiles(store, screenFiles([picked('picked-file')]), 'rule', quiet)
    expect(findOriginal).not.toHaveBeenCalled()
    expect((await store.list())[0]).toMatchObject({ driveFileId: 'picked-file', driveLinked: true })
  })
})

describe('메모리', () => {
  const stored = (id: string, change: Partial<Doc> = {}) => ({ id, title: id, type: 'pdf', driveFileId: `f-${id}`, tags: [], status: 'done', saved: true, ...change })

  it('최근에 연 원본만 크기에 맞춰 남기고, 방금 연 것은 커도 남긴다', async () => {
    const sizes: Record<string, number> = { a: 30, b: 25, c: 20, d: 90 }
    vi.mocked(downloadOriginal).mockImplementation(async (id) => {
      const blob = { size: sizes[id.slice(2)] * 1e6, name: id, slice: () => blob }
      return blob as unknown as Blob
    })
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => (blob as unknown as { name: string }).name)
    const revoked = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    library.docs = Object.keys(sizes).map((id) => stored(id))
    const store = createRemoteStore()
    const docs = await store.list()
    const open = async (id: string) => {
      revoked.mockClear()
      await store.openOriginal(docs.find((d) => d.id === id)!)
      await new Promise((done) => setTimeout(done))
      return revoked.mock.calls.map(([address]) => address)
    }
    expect(await open('a')).toEqual([])
    expect(await open('b')).toEqual([])
    // 다시 연 a가 가장 최근이라 b부터 놓습니다.
    expect(await open('a')).toEqual([])
    expect(await open('c')).toEqual(['f-b'])
    expect(await open('d')).toEqual(['f-a', 'f-c'])
    expect(vi.mocked(downloadOriginal)).toHaveBeenCalledTimes(4)
    vi.restoreAllMocks()
  })

  it('분석이 끝난 PDF의 글자는 놓고, 화면에 보이는 MD의 글자는 남긴다', async () => {
    library.docs = [stored('p', { status: 'analyzing' }), stored('m', { type: 'md' }), stored('q')]
    const store = createRemoteStore()
    const pagesOf = async (id: string) => (await store.list()).find((d) => d.id === id)!.pages
    await store.list()
    for (const id of ['p', 'm', 'q']) expect(await store.loadPages(id)).toEqual([law])
    expect([await pagesOf('p'), await pagesOf('m'), await pagesOf('q')]).toEqual([[law], [law], []])
    await store.saveAnalysis('p', { pages: [law], status: 'done', summary: '' }, [])
    expect(await pagesOf('p')).toEqual([])
  })

  it('주제를 묻기 전에는 태그 없는 PDF의 글자를 남기고, 고른 주제는 글자를 놓은 PDF에도 붙는다', async () => {
    library.topics = { names: [], asked: false }
    library.docs = [stored('p', { status: 'analyzing' }), stored('q')]
    const store = createRemoteStore()
    await store.list()
    await store.saveAnalysis('p', { pages: [law], status: 'done', summary: '' }, [])
    const [p, q] = await store.list()
    expect([p.pages, q.pages]).toEqual([[law], []])
    expect(await applyTopics(store, ['형법'], ['p', 'q'])).toBe(2)
    expect(sent('POST', 'tags').map((c) => c.body.tags)).toEqual(Array(2).fill([{ name: '형법', source: 'rule' }]))
  })
})
