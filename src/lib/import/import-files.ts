import type { Attempt, StopReason } from '@/lib/ai/queue'
import { buildRequest } from '@/lib/ai/queue'
import type { TagRequest } from '@/lib/ai/contract'
import { getTagCounts, isScanned } from '@/lib/documents/rules'
import type { DocumentStore } from '@/lib/documents/store'
import type { Doc } from '@/lib/documents/types'
import { titleOf, typeOf, type ScreenedFiles } from './files'
import { openFile, sha256, UnreadableFileError } from './read'
import { MAX_AUTO_TAGS, matchRuleTags } from './rule-tags'
import type { ImportResult } from './summary'

/** ai는 넣은 뒤 AI에 보내고, rule은 브라우저 안에서 간이 태그만 붙입니다. */
export type ImportMode = 'ai' | 'rule'

interface Progress {
  /** 문서가 새로 보이거나 바뀌었을 때 */
  onChange(): Promise<void>
  /** 파일 하나를 태그까지 끝냈을 때 */
  onFileDone(): void
}

export interface Imported extends ImportResult {
  /** 간이 태그 규칙을 쓴 문서 */
  ruleIds: string[]
  /** AI에 보낼 문서. 아직 "분석 중"입니다. */
  aiIds: string[]
}

/** 같은 묶음 안에서도 앞에 넣은 문서와 비교되도록 하나씩 넣습니다. 한 파일이 실패해도 나머지는 계속합니다. */
export async function importFiles(
  store: DocumentStore,
  { accepted, excluded }: ScreenedFiles,
  mode: ImportMode,
  { onChange, onFileDone }: Progress,
): Promise<Imported> {
  const result: Imported = { added: 0, duplicates: 0, excluded, unreadable: [], ruleIds: [], aiIds: [] }
  const startedAt = Date.now()

  for (const [index, file] of accepted.entries()) {
    let waitsForAi = false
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
      await onChange()

      const pages = opened.type === 'md' ? doc.pages : await opened.readPages()
      if (isScanned(opened.type, pages)) {
        await store.saveAnalysis(id, { pages, status: 'no_text' }, [])
      } else if (mode === 'ai' && pages.some((page) => page.trim())) {
        waitsForAi = true
        await store.saveAnalysis(id, { pages, status: 'analyzing' }, [])
        result.aiIds.push(id)
      } else {
        await finishWithRules(store, { ...doc, pages })
        result.ruleIds.push(id)
      }
      await onChange()
    } catch (error) {
      if (!(error instanceof UnreadableFileError)) throw error
      result.unreadable.push({ name: file.name, reason: error.reason })
    } finally {
      if (!waitsForAi) onFileDone()
    }
  }
  return result
}

async function finishWithRules(store: DocumentStore, { id, title, pages }: Pick<Doc, 'id' | 'title' | 'pages'>) {
  const names = matchRuleTags(title, pages, await knownTags(store))
  await store.saveAnalysis(
    id,
    { pages, status: 'done' },
    names.map((name) => ({ name, source: 'rule' })),
  )
}

export interface AiResult {
  /** 답이 없어 간이 태그로 바꾼 문서 수 */
  failed: number
  /** AI를 멈춘 이유. 남은 문서는 모두 간이 태그로 바꿨습니다. */
  stop: StopReason | null
  ruleIds: string[]
}

/** 문서를 하나씩 AI에 보내고, 안 되면 간이 태그를 붙입니다. (AI-07) */
export async function analyzeWithAi(
  store: DocumentStore,
  tag: (makeRequest: () => Promise<TagRequest>) => Promise<Attempt>,
  docIds: string[],
  { onChange, onFileDone }: Progress,
): Promise<AiResult> {
  const result: AiResult = { failed: 0, stop: null, ruleIds: [] }
  for (const id of docIds) {
    const doc = (await store.list()).find((d) => d.id === id)
    if (doc) {
      const attempt: Attempt = result.stop
        ? { stop: result.stop }
        : await tag(async () => buildRequest(doc.pages, await knownTags(store)))
      if ('tags' in attempt) {
        await store.saveAnalysis(
          id,
          { pages: doc.pages, status: 'done' },
          attempt.tags.map((name) => ({ name, source: 'ai' })),
        )
      } else {
        if ('stop' in attempt) result.stop = attempt.stop
        else result.failed++
        await finishWithRules(store, doc)
        result.ruleIds.push(id)
      }
      await onChange()
    }
    onFileDone()
  }
  return result
}

/** 지금 쓰는 모든 태그(많이 쓰는 순서)와 처음에 고른 주제입니다. */
async function knownTags(store: DocumentStore): Promise<string[]> {
  const attached = getTagCounts(await store.list()).map((t) => t.name)
  return [...new Set([...attached, ...(await store.getTopics()).names])]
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
