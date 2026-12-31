import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { findOriginal, uploadOriginal } from './client'

const hash = 'a'.repeat(64)
let files: object[] | null
let asked: { url: URL; init: RequestInit }[]

beforeEach(() => {
  files = []
  asked = []
  vi.stubGlobal('fetch', async (address: string, init: RequestInit) => {
    if (address === '/api/drive/token') return Response.json({ accessToken: 't', expiresIn: 3600 })
    asked.push({ url: new URL(address), init })
    if (init.method === 'POST') return new Response(null, { headers: { location: 'https://upload.example/1' } })
    if (init.method === 'PUT') return Response.json({ id: 'new' })
    return files ? Response.json({ files }) : new Response(null, { status: 500 })
  })
})
afterEach(() => vi.unstubAllGlobals())

const find = (name = 'a.md', inUse: string[] = []) => findOriginal(name, hash, new Set(inUse))

it('내용이 같은 파일만 찾고, 앱이 올린 것을 먼저 고른다', async () => {
  files = [
    { id: 'edited', sha256Checksum: 'b'.repeat(64), appProperties: { sha256: hash } },
    { id: 'old', sha256Checksum: hash },
    { id: 'mine', sha256Checksum: hash, appProperties: { sha256: hash } },
  ]
  expect(await find()).toEqual({ id: 'mine', byApp: true })
  expect(await find('a.md', ['mine'])).toEqual({ id: 'old', byApp: false })
  expect(await find('a.md', ['mine', 'old'])).toBeNull()
})

it('휴지통은 빼고 찾으며, 이름의 따옴표와 역슬래시가 검색식을 깨지 않는다', async () => {
  await find("it's \\ a.md")
  const q = asked[0].url.searchParams.get('q')!
  expect(q).toContain('trashed = false')
  expect(q).toContain("name = 'it\\'s \\\\ a.md'")
})

it('물어보지 못하면 없는 것으로 보아 새로 올리게 한다', async () => {
  files = null
  expect(await find()).toBeNull()
})

it('올릴 때 내용의 고유값을 남긴다', async () => {
  expect(await uploadOriginal('a.md', 'text/markdown', new Blob(['x']), hash)).toBe('new')
  expect(JSON.parse(asked[0].init.body as string)).toEqual({ name: 'a.md', mimeType: 'text/markdown', appProperties: { sha256: hash } })
})
