import { excerptOf, isScanned } from './rules'
import data from './sample-data.json'
import { firstSentence } from './summary'
import type { Doc, DocType } from './types'

/*
 * 개발용 샘플 13개입니다. (PRD 10-6) 페이즈 6에서 앱에서 뺍니다.
 * sample-data.json은 scripts/make-samples.mjs가 만들므로 직접 고치지 않습니다.
 */

async function readText(url: string): Promise<string> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`샘플을 열 수 없습니다: ${response.status}`)
  return response.text()
}

/** 샘플 PDF의 첫 쪽 그림은 볼 때 그립니다. */
export async function drawSamplePreview(doc: Doc): Promise<Blob | null> {
  if (doc.type !== 'pdf' || !doc.file) return null
  const { openFile } = await import('@/lib/import/read')
  const response = await fetch(doc.file)
  const opened = await openFile('sample.pdf', await response.arrayBuffer())
  return (await opened.readPreview())?.image ?? null
}

export function loadSamples(): Promise<Doc[]> {
  return Promise.all(
    data.map(async (sample) => {
      const type = sample.type as DocType
      const file = `/samples/${encodeURIComponent(sample.fileName)}`
      const pages = sample.pages ?? [await readText(file)]
      const status = isScanned(type, pages) ? 'no_text' : 'done'
      return {
        id: sample.id,
        title: sample.title,
        type,
        file,
        hash: sample.hash,
        addedAt: sample.addedAt,
        status,
        tags: sample.tags.map((name) => ({ name, source: 'ai' as const })),
        pages,
        pageCount: pages.length,
        excerpt: excerptOf(type, pages),
        summary: firstSentence(pages, status, sample.title),
        home: null,
        tierPick: null,
        hasPreview: type === 'pdf',
      }
    }),
  )
}
