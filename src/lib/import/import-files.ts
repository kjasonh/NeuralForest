import { isScanned } from '@/lib/documents/rules'
import type { DocumentStore } from '@/lib/documents/store'
import type { Doc } from '@/lib/documents/types'
import { titleOf, typeOf, type ScreenedFiles } from './files'
import { openFile, sha256, UnreadableFileError } from './read'
import { MAX_AUTO_TAGS, matchRuleTags } from './rule-tags'
import type { ImportResult } from './summary'

interface Progress {
  /** 문서가 새로 보이거나 바뀌었을 때 */
  onChange(): Promise<void>
  /** 파일 하나를 끝냈을 때 */
  onFileDone(): void
}

/** 같은 묶음 안에서도 앞에 넣은 문서와 비교되도록 하나씩 넣습니다. 한 파일이 실패해도 나머지는 계속합니다. */
export async function importFiles(
  store: DocumentStore,
  { accepted, excluded }: ScreenedFiles,
  { onChange, onFileDone }: Progress,
): Promise<ImportResult & { ids: string[] }> {
  const result: ImportResult & { ids: string[] } = { added: 0, duplicates: 0, excluded, unreadable: [], ids: [] }
  const startedAt = Date.now()

  for (const [index, file] of accepted.entries()) {
    try {
      const bytes = await file.arrayBuffer().catch(() => {
        throw new UnreadableFileError('broken')
      })
      const hash = await sha256(bytes)
      if ((await store.list()).some((d) => d.hash === hash)) {
        result.duplicates++
        continue
      }
      const opened = await openFile(file.name, bytes)
      const id = `doc-${crypto.randomUUID()}`
      const title = titleOf(file.name)
      const mime = typeOf(file.name) === 'pdf' ? 'application/pdf' : 'text/markdown'
      const doc: Doc = {
        id,
        title,
        type: opened.type,
        file: URL.createObjectURL(file.slice(0, file.size, mime)),
        hash,
        // 함께 넣은 문서는 고른 순서대로 위에서부터 보입니다.
        addedAt: new Date(startedAt - index).toISOString(),
        status: 'analyzing',
        tags: [],
        pages: opened.type === 'md' ? await opened.readPages() : [],
      }
      // 글자를 다 뽑기 전에 목록에 보여, 바로 열어 읽을 수 있게 합니다. (IN-06)
      await store.add([doc])
      result.added++
      result.ids.push(id)
      await onChange()

      const pages = opened.type === 'md' ? doc.pages : await opened.readPages()
      const scanned = isScanned(opened.type, pages)
      const names = scanned ? [] : matchRuleTags(title, pages, await tagCandidates(store))
      await store.finishAnalysis(
        id,
        { pages, status: scanned ? 'no_text' : 'done' },
        names.map((name) => ({ name, source: 'rule' })),
      )
      await onChange()
    } catch (error) {
      if (!(error instanceof UnreadableFileError)) throw error
      result.unreadable.push({ name: file.name, reason: error.reason })
    } finally {
      onFileDone()
    }
  }
  return result
}

/** 지금 쓰는 모든 태그와 처음에 고른 주제입니다. */
async function tagCandidates(store: DocumentStore): Promise<string[]> {
  const attached = (await store.list()).flatMap((d) => d.tags.map((t) => t.name))
  return [...(await store.getTopics()).names, ...attached]
}

/** 고른 주제를 방금 넣은 문서에 간이 태그 규칙으로 붙이고, 붙은 문서 수를 돌려줍니다. (RT-05) */
export async function applyTopics(store: DocumentStore, topics: string[], docIds: string[]): Promise<number> {
  let tagged = 0
  for (const doc of await store.list()) {
    if (!docIds.includes(doc.id) || doc.status !== 'done') continue
    const room = MAX_AUTO_TAGS - doc.tags.filter((t) => t.source !== 'manual').length
    const attached = new Set(doc.tags.map((t) => t.name))
    const names = matchRuleTags(
      doc.title,
      doc.pages,
      topics.filter((name) => !attached.has(name)),
      Math.max(room, 0),
    )
    if (names.length === 0) continue
    await store.addTags(
      doc.id,
      names.map((name) => ({ name, source: 'rule' })),
    )
    tagged++
  }
  return tagged
}
