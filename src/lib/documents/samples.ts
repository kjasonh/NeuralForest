import { isScanned } from './rules'
import data from './sample-data.json'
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

export function loadSamples(): Promise<Doc[]> {
  return Promise.all(
    data.map(async (sample) => {
      const type = sample.type as DocType
      const file = `/samples/${encodeURIComponent(sample.fileName)}`
      const pages = sample.pages ?? [await readText(file)]
      return {
        id: sample.id,
        title: sample.title,
        type,
        file,
        hash: sample.hash,
        addedAt: sample.addedAt,
        status: isScanned(type, pages) ? 'no_text' : 'done',
        tags: sample.tags.map((name) => ({ name, source: 'ai' as const })),
        pages,
      }
    }),
  )
}
