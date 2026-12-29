import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { afterEach, expect, it, vi } from 'vitest'
import data from './sample-data.json'
import { loadSamples } from './samples'

afterEach(() => vi.unstubAllGlobals())

it('샘플은 PDF 5개와 MD 8개이고, 적어 둔 파일이 모두 있다', async () => {
  expect(data.filter((d) => d.type === 'pdf')).toHaveLength(5)
  expect(data.filter((d) => d.type === 'md')).toHaveLength(8)
  expect((await readdir('public/samples')).map((n) => n.normalize('NFC')).sort()).toEqual(
    data.map((d) => d.fileName).sort(),
  )
})

it.each(data)('$fileName: 고유값이 파일 내용과 같다', async ({ fileName, hash }) => {
  const bytes = await readFile(`public/samples/${fileName}`)
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(hash)
})

it('13번만 스캔 문서다', async () => {
  vi.stubGlobal('fetch', async () => new Response('본문'))
  const docs = await loadSamples()
  expect(docs.filter((d) => d.status === 'no_text').map((d) => d.id)).toEqual(['doc-13'])
})

it('파일을 받지 못하면 실패한다', async () => {
  vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))
  await expect(loadSamples()).rejects.toThrow()
})
