import type { Attempt, StopReason } from '@/lib/ai/queue'
import { buildRequest } from '@/lib/ai/queue'
import { MAX_BATCH, type DocTags, type TagRequest } from '@/lib/ai/contract'
import { excerptOf, getTagCounts, isScanned } from '@/lib/documents/rules'
import { SaveError, type DocumentStore, type SaveFailure, type SaveInput } from '@/lib/documents/store'
import { firstSentence } from '@/lib/documents/summary'
import type { Doc, ImportMode } from '@/lib/documents/types'
import { downloadOriginal, DriveError } from '@/lib/drive/client'
import { MAX_BYTES, titleOf, typeOf, type Incoming, type ScreenedFiles } from './files'
import { openFile, sha256, UnreadableFileError } from './read'
import { MAX_AUTO_TAGS, matchRuleTags } from './rule-tags'
import type { ImportResult } from './summary'

interface Progress {
  /** 문서가 새로 보이거나 바뀌었을 때 */
  onChange(): Promise<void>
  /** 파일 하나를 태그까지 끝냈을 때 */
  onFileDone(): void
  /** AI에 보낼 문서가 한 묶음 모였을 때. 없으면 결과의 aiIds에 모두 담습니다. */
  onAiReady?(docIds: string[]): void
}

/** 문서 하나를 저장하는 데 필요한 것. 실패하면 그대로 다시 시도합니다. */
export interface SaveJob extends SaveInput {
  docId: string
  title: string
}

interface Tagging {
  /** 간이 태그 규칙을 쓴 문서 */
  ruleIds: string[]
  /** AI에 보낼 문서. 아직 "분석 중"입니다. */
  aiIds: string[]
  /** 저장은 됐지만 태그를 저장하지 못한 문서 수. 다음에 열 때 이어서 합니다. */
  interrupted: number
}

export type Saved = Pick<ImportResult, 'added' | 'duplicates'> & Tagging & { unsaved: UnsavedJob[] }
export type UnsavedJob = SaveJob & { reason: SaveFailure }
export type Imported = ImportResult & Saved

/** 드라이브에서 고른 파일이면 내용을 받아 옵니다. */
async function contentOf(item: Incoming): Promise<File> {
  if (item instanceof File) return item
  try {
    return new File([await downloadOriginal(item.driveFileId)], item.name)
  } catch (error) {
    throw new UnreadableFileError(error instanceof DriveError && error.reason === 'disconnected' ? 'disconnected' : 'drive')
  }
}

/** 동시에 받고 읽는 파일 수. PDF마다 따로 읽으므로 함께 하면 빨라지고, 더 늘리면 메모리를 많이 씁니다. */
const PARALLEL = 3

/**
 * 파일을 받고 글자를 뽑는 일은 몇 개씩 함께 하고, 중복 확인과 저장은 고른 순서대로 하나씩 합니다.
 * 같은 묶음 안에서도 앞에 넣은 문서와 비교됩니다. 한 파일이 실패해도 나머지는 계속합니다.
 */
export async function importFiles(
  store: DocumentStore,
  { accepted, excluded: screened }: ScreenedFiles,
  mode: ImportMode,
  progress: Progress,
): Promise<Imported> {
  const excluded = [...screened]
  const result: Imported = {
    added: 0,
    duplicates: 0,
    excluded,
    unreadable: [],
    unsaved: [],
    ruleIds: [],
    aiIds: [],
    interrupted: 0,
  }
  const startedAt = Date.now()
  const claimInOrder = createLine()
  const saveInOrder = createLine()

  const importOne = async (item: Incoming, index: number) => {
    const claim = claimInOrder()
    const save = saveInOrder()
    try {
      const file = await contentOf(item)
      // 선택 창이 크기를 알려 주지 않은 파일입니다.
      if (file.size > MAX_BYTES) {
        excluded.push({ name: file.name, reason: 'too_large' })
        progress.onFileDone()
        return
      }
      const bytes = await file.arrayBuffer().catch(() => {
        throw new UnreadableFileError('broken')
      })
      const hash = await sha256(bytes)
      await claim.turn
      // 저장하다 만 문서를 다시 넣으면 그 자리에 이어서 저장합니다.
      const same = (await store.list()).find((d) => d.hash === hash)
      if (same && !same.unsaved) {
        result.duplicates++
        progress.onFileDone()
        return
      }
      const opened = await openFile(file.name, bytes)
      const mime = typeOf(file.name) === 'pdf' ? 'application/pdf' : 'text/markdown'
      const doc: Doc = {
        id: same?.id ?? crypto.randomUUID(),
        title: titleOf(file.name),
        type: opened.type,
        file: URL.createObjectURL(file.slice(0, file.size, mime)),
        hash,
        // 함께 넣은 문서는 고른 순서대로 위에서부터 보입니다.
        addedAt: new Date(startedAt - index).toISOString(),
        status: 'analyzing',
        tags: same?.tags ?? [],
        pages: opened.type === 'md' ? await opened.readPages() : [],
        pageCount: opened.pageCount,
        excerpt: '',
        summary: '',
        home: same?.home ?? null,
        tierPick: same?.tierPick ?? null,
        hasPreview: false,
      }
      doc.excerpt = excerptOf(doc.type, doc.pages)
      // 글자를 다 뽑기 전에 목록에 보여, 바로 열어 읽을 수 있게 합니다. (IN-06)
      await store.add([doc])
      claim.done()
      await progress.onChange()

      const preview = await opened.readPreview()
      if (preview) {
        await store.showPreview(doc.id, preview)
        await progress.onChange()
      }
      const linkTo = 'driveFileId' in item ? item.driveFileId : null
      const pages = opened.type === 'md' ? doc.pages : await opened.readPages()
      await save.turn
      await saveAndTag(store, { docId: doc.id, title: doc.title, file, pages, mode, preview, linkTo }, result, progress)
      // 나머지를 읽는 동안 AI가 먼저 시작할 수 있게 한 묶음이 차면 바로 넘깁니다.
      if (progress.onAiReady && result.aiIds.length >= MAX_BATCH) progress.onAiReady(result.aiIds.splice(0, MAX_BATCH))
    } catch (error) {
      if (!(error instanceof UnreadableFileError)) throw error
      result.unreadable.push({ name: item.name, reason: error.reason })
      progress.onFileDone()
    } finally {
      claim.done()
      save.done()
    }
  }

  let next = 0
  let stopped = false
  const work = async () => {
    while (!stopped && next < accepted.length) {
      const index = next++
      try {
        await importOne(accepted[index], index)
      } catch (error) {
        stopped = true
        throw error
      }
    }
  }
  // 하나가 멈춰도 하던 파일은 끝까지 마친 뒤에 알립니다.
  const ended = await Promise.allSettled(Array.from({ length: PARALLEL }, work))
  const failure = ended.find((end) => end.status === 'rejected')
  if (failure) throw failure.reason
  return result
}

/** 부른 순서대로 차례(turn)가 오는 줄입니다. 앞사람이 done을 부르면 다음 차례가 됩니다. */
function createLine() {
  let last = Promise.resolve()
  return () => {
    const turn = last
    let leave = () => {}
    const left = new Promise<void>((resolve) => (leave = resolve))
    last = turn.then(() => left)
    return { turn, done: () => leave() }
  }
}

/** 저장하지 못한 문서를 다시 저장합니다. (ST-08) */
export async function retrySaves(store: DocumentStore, jobs: SaveJob[], progress: Progress): Promise<Saved> {
  const result: Saved = { added: 0, duplicates: 0, unsaved: [], ruleIds: [], aiIds: [], interrupted: 0 }
  for (const job of jobs) await saveAndTag(store, job, result, progress)
  return result
}

/** 저장한 뒤에만 태그를 붙입니다. AI에 보낼 문서는 aiIds에 모아 두고 나중에 보냅니다. */
async function saveAndTag(store: DocumentStore, job: SaveJob, result: Saved, { onChange, onFileDone }: Progress) {
  let docId: string
  try {
    docId = await store.persist(job.docId, job)
  } catch (error) {
    if (!(error instanceof SaveError)) throw error
    if (error.reason === 'duplicate') result.duplicates++
    else result.unsaved.push({ ...job, reason: error.reason })
    await onChange()
    onFileDone()
    return
  }
  result.added++
  const doc = (await store.list()).find((d) => d.id === docId)!
  const { pages, mode } = job
  if (mode === 'ai' && !isScanned(doc.type, pages) && pages.some((page) => page.trim())) {
    await store.saveAnalysis(docId, { pages, status: 'analyzing', summary: '' }, [])
    result.aiIds.push(docId)
    await onChange()
    return
  }
  try {
    if (await finishWithoutAi(store, { ...doc, pages })) result.ruleIds.push(docId)
  } catch {
    result.interrupted++
  }
  await onChange()
  onFileDone()
}

/** 스캔 문서는 태그 없이, 나머지는 간이 태그로 끝냅니다. 간이 태그 규칙을 썼으면 true입니다. */
async function finishWithoutAi(store: DocumentStore, doc: Doc): Promise<boolean> {
  if (isScanned(doc.type, doc.pages)) {
    await store.saveAnalysis(doc.id, { pages: doc.pages, status: 'no_text', summary: firstSentence([], 'no_text') }, [])
    return false
  }
  await finishWithRules(store, doc)
  return true
}

/**
 * 분석 중에 창을 닫은 문서를 이어서 합니다. (개발 계획 5장 3번)
 * "AI 없이 넣기"로 넣은 문서는 여기서 간이 태그로 끝내고, AI를 고른 문서의 번호만 돌려줍니다.
 */
export async function resumeAnalysis(store: DocumentStore, { onChange, onFileDone }: Progress) {
  const result: Tagging = { ruleIds: [], aiIds: [], interrupted: 0 }
  for (const { id } of unfinished(await store.list())) {
    try {
      const pages = await store.loadPages(id)
      const doc = (await store.list()).find((d) => d.id === id)
      if (doc?.mode === 'ai' && !isScanned(doc.type, pages) && pages.some((page) => page.trim())) {
        result.aiIds.push(id)
        continue
      }
      if (doc && (await finishWithoutAi(store, { ...doc, pages }))) result.ruleIds.push(id)
    } catch {
      result.interrupted++
    }
    await onChange()
    onFileDone()
  }
  return result
}

/** 저장은 됐지만 분석이 끝나지 않은 문서 */
export const unfinished = (docs: Doc[]) => docs.filter((d) => d.status === 'analyzing' && !d.unsaved)

async function finishWithRules(store: DocumentStore, { id, title, pages }: Pick<Doc, 'id' | 'title' | 'pages'>) {
  const names = matchRuleTags(title, pages, await knownTags(store))
  await store.saveAnalysis(
    id,
    { pages, status: 'done', summary: firstSentence(pages, 'done', title) },
    names.map((name) => ({ name, source: 'rule' })),
  )
}

export interface AiResult {
  /** 답이 없어 간이 태그로 바꾼 문서 수 */
  failed: number
  /** AI를 멈춘 이유. 남은 문서는 모두 간이 태그로 바꿨습니다. */
  stop: StopReason | null
  ruleIds: string[]
  interrupted: number
}

/**
 * 문서를 몇 개씩 묶어 AI에 보냅니다. 묶음이 막히면 두 번까지 더, 빠진 문서는 하나씩 한 번 더 보내고, 그래도 안 되면 간이 태그를 붙입니다.
 * 한 문서 때문에 묶음 전체가 막혀도 나머지는 태그를 받습니다. (AI-07)
 */
export async function analyzeWithAi(
  store: DocumentStore,
  tag: (makeRequest: () => Promise<TagRequest>) => Promise<Attempt>,
  docIds: string[],
  { onChange, onFileDone }: Progress,
): Promise<AiResult> {
  const result: AiResult = { failed: 0, stop: null, ruleIds: [], interrupted: 0 }

  /** 태그를 받은 문서는 저장하고, 받지 못한 문서를 돌려줍니다. */
  const send = async (docs: Doc[]): Promise<Doc[]> => {
    if (result.stop) return docs
    const attempt = await tag(async () => buildRequest(docs.map((d) => d.pages), await knownTags(store)))
    if ('stop' in attempt) result.stop = attempt.stop
    if (!('results' in attempt)) return docs
    const missing: Doc[] = []
    for (const [i, doc] of docs.entries()) {
      const answer = attempt.results[i]
      if (answer) await finish(doc, () => saveAnswer(store, doc, answer))
      else missing.push(doc)
    }
    return missing
  }

  const finish = async (doc: Doc, save: () => Promise<void>) => {
    try {
      // 기다리는 동안 지운 문서입니다.
      if ((await store.list()).some((d) => d.id === doc.id)) await save()
    } catch {
      result.interrupted++
    }
    await onChange()
    onFileDone()
  }

  for (let start = 0; start < docIds.length; start += MAX_BATCH) {
    const ids = docIds.slice(start, start + MAX_BATCH)
    const list = await store.list()
    const docs = ids.flatMap((id) => list.find((d) => d.id === id) ?? [])
    for (let gone = docs.length; gone < ids.length; gone++) onFileDone()
    if (docs.length === 0) continue
    let missing = await send(docs)
    // 제미나이가 잠깐 바쁠 때가 많아, 모두 빠졌으면 묶음째로 두 번까지 더 보냅니다.
    for (let again = 0; again < 2 && missing.length === docs.length; again++) missing = await send(missing)
    for (const doc of missing) {
      if (docs.length > 1 && (await send([doc])).length === 0) continue
      if (!result.stop) result.failed++
      await finish(doc, async () => {
        await finishWithRules(store, doc)
        result.ruleIds.push(doc.id)
      })
    }
  }
  return result
}

const saveAnswer = (store: DocumentStore, { id, pages, title }: Doc, { tags, summary }: DocTags) =>
  store.saveAnalysis(
    id,
    { pages, status: 'done', summary: summary ?? firstSentence(pages, 'done', title) },
    tags.map((name) => ({ name, source: 'ai' })),
  )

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
