import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ScreenedFiles } from '@/lib/import/files'
import { fetchAvailability, sendTagRequest } from '@/lib/ai/client'
import type { Availability } from '@/lib/ai/contract'
import { createTagger } from '@/lib/ai/queue'
import {
  analyzeWithAi,
  applyTopics,
  importFiles,
  resumeAnalysis,
  retrySaves,
  unfinished,
  type Saved,
} from '@/lib/import/import-files'
import { suggestTopics } from '@/lib/import/rule-tags'
import {
  summarizeAi,
  summarizeImport,
  summarizeInterrupted,
  summarizeUnsaved,
  type Notice,
} from '@/lib/import/summary'
import { cardPacks, needsHome } from '@/lib/packs/rules'
import { nextColor } from '@/lib/packs/palette'
import type { BigPack, Tier } from '@/lib/packs/types'
import { fetchLibrary } from './early'
import { clearPreviews } from './preview'
import { createRemoteStore, LoginRequiredError, type ServerLibrary } from './remote-store'
import { buildLinks, parseTagInput } from './rules'
import { drawSamplePreview, loadSamples } from './samples'
import { createMemoryStore, type DocumentStore } from './store'
import type { Doc, ImportMode, Tag } from './types'

export interface ToastData extends Notice {
  id: number
  action?: { label: string; run: () => void }
}

export type LibraryStatus = 'checking' | 'signed_out' | 'loading' | 'ready' | 'library_error' | 'samples_error'

export interface AnalysisState {
  total: number
  done: number
}

export interface TopicRequest {
  /** 태그가 하나도 붙지 않은 문서 수 */
  untagged: number
  /** 고른 주제를 붙여 볼 문서가 ruleIds의 어디부터인지 */
  from: number
  words: string[]
}

// 로그인하면 DB와 드라이브 저장소로 바뀝니다. 체험할 때는 샘플을 메모리에만 둡니다.
let store: DocumentStore = createMemoryStore(loadSamples, drawSamplePreview)
const tag = createTagger(sendTagRequest)
let lastToastId = 0

/** 여러 창에서 함께 보내면 제미나이의 분당 한도를 넘으므로, 한 창씩 차례로 분석합니다. */
const withAiLock = (work: () => Promise<void>) => navigator.locks.request('neuralforest-ai', work)

/** 큰 팩에 들지 않은 팩이 있거나 대표 팩이 맞지 않으면 다시 맞춰야 합니다. 맞추다 끊긴 때를 위한 확인입니다. */
function isUnsorted(docs: Doc[], packs: BigPack[]): boolean {
  const members = cardPacks(docs)
  const placed = new Set(packs.flatMap((g) => g.covers.map((c) => c.tag)))
  return [...members.keys()].some((name) => !placed.has(name)) || docs.some((d) => needsHome(d, members, false))
}

export function useDocuments() {
  const [docs, setDocs] = useState<Doc[]>([])
  const [packs, setPacks] = useState<BigPack[]>([])
  const [status, setStatus] = useState<LibraryStatus>('checking')
  /** 로그인한 사람의 이메일. 샘플을 열었으면 null입니다. */
  const [email, setEmail] = useState<string | null>(null)
  const [picture, setPicture] = useState<string | null>(null)
  const [analysis, setAnalysis] = useState<AnalysisState | null>(null)
  const [toasts, setToasts] = useState<ToastData[]>([])
  const [topicRequest, setTopicRequest] = useState<TopicRequest | null>(null)
  // 확인이 끝나기 전에는 null입니다.
  const [availability, setAvailability] = useState<Availability | null>(null)
  // 파일 넣기와 AI 분석은 따로 줄을 섭니다. 분석 중에 더 넣은 문서도 목록에는 바로 보입니다. (IN-08)
  const importQueue = useRef(Promise.resolve())
  const aiQueue = useRef(Promise.resolve())
  // 창이 떠 있는 동안 간이 태그로 넣은 문서에도 고른 주제를 붙이려고 끝난 순서대로 모읍니다.
  const ruleIds = useRef<string[]>([])
  const saving = useRef(false)

  const refresh = useCallback(async () => {
    const [list, saved] = await Promise.all([store.list(), store.packs()])
    setDocs(list)
    setPacks(saved)
  }, [])
  /** 문서나 태그가 바뀐 뒤에 팩을 다시 맞춥니다. 실패하면 다음에 열 때 다시 합니다. */
  const organize = useCallback(
    async (docIds: string[]) => {
      try {
        await store.organize(docIds)
      } catch {
        return
      }
      await refresh()
    },
    [refresh],
  )
  const notify = useCallback(
    (notice: Notice, action?: ToastData['action']) =>
      setToasts((list) =>
        // 묶음마다 같은 이유로 멈추면 한 번만 알립니다.
        !action && notice.tone === 'warn' && list.some((t) => !t.action && t.message === notice.message && t.details.join() === notice.details.join())
          ? list
          : [...list, { ...notice, action, id: ++lastToastId }],
      ),
    [],
  )
  const dismissToast = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), [])

  /** 간이 태그로 넣은 문서에 태그가 하나도 없으면, 처음 한 번만 주제를 묻습니다. (RT-04) */
  const askTopicsOnce = useCallback(async (docIds: string[]) => {
    const from = ruleIds.current.length
    ruleIds.current.push(...docIds)
    if ((await store.getTopics()).asked) return
    const untagged = (await store.list()).filter(
      (d) => docIds.includes(d.id) && d.status === 'done' && d.tags.length === 0,
    )
    if (untagged.length === 0) return
    await store.markTopicsAsked()
    setTopicRequest({
      untagged: untagged.length,
      from,
      words: suggestTopics(untagged),
    })
  }, [])

  /** 문서 count개의 진행 표시를 시작합니다. */
  const startProgress = useCallback(
    (count: number) => {
      let left = count
      if (count > 0) setAnalysis((a) => ({ total: (a?.total ?? 0) + count, done: a?.done ?? 0 }))
      const finish = (n: number) => {
        if (n === 0) return
        left -= n
        setAnalysis((a) => a && (a.done + n >= a.total ? null : { ...a, done: a.done + n }))
      }
      return { onChange: refresh, onFileDone: () => finish(1), finishAll: () => finish(left) }
    },
    [refresh],
  )
  type Progress = ReturnType<typeof startProgress>

  const failImport = useCallback(
    (progress: Progress, error: unknown) => {
      progress.finishAll()
      const message =
        error instanceof LoginRequiredError
          ? '로그인이 끝났습니다. 다시 로그인해 주세요'
          : '문서를 넣는 중에 문제가 생겼습니다. 다시 넣어 주세요'
      notify({ tone: 'warn', message, details: [] })
    },
    [notify],
  )

  const queueAi = useCallback(
    (docIds: string[], progress: Progress) => {
      if (docIds.length === 0) return
      aiQueue.current = aiQueue.current.then(() =>
        withAiLock(async () => {
          try {
            const ai = await analyzeWithAi(store, tag, docIds, progress)
            // 태그를 하나도 저장하지 못했으면 간이 태그를 붙였다고 알리지 않습니다.
            if (ai.interrupted < docIds.length) summarizeAi(ai).forEach((notice) => notify(notice))
            if (ai.interrupted > 0) notify(summarizeInterrupted(ai.interrupted))
            if (ai.stop === 'region') setAvailability('region')
            if (ai.stop === 'denied') setAvailability('locked')
            await organize(docIds)
            await askTopicsOnce(ai.ruleIds)
          } catch (error) {
            failImport(progress, error)
          }
        }),
      )
    },
    [askTopicsOnce, failImport, notify, organize],
  )

  /** 파일을 저장하는 일을 차례로 합니다. 넣는 중에 더 넣으면 뒤에 이어서 합니다. */
  const queueSaves = useCallback(
    (count: number, work: (progress: Progress) => Promise<Saved>) => {
      const progress = startProgress(count)
      const run = async () => {
        saving.current = true
        try {
          const result = await work(progress)
          if (result.unsaved.length > 0) {
            const jobs = result.unsaved
            notify(summarizeUnsaved(jobs), {
              label: '다시 시도',
              run: () => queueSavesRef.current(jobs.length, retry(jobs)),
            })
          }
          if (result.interrupted > 0) notify(summarizeInterrupted(result.interrupted))
          queueAi(result.aiIds, progress)
          if (result.ruleIds.length > 0) await organize(result.ruleIds)
          await askTopicsOnce(result.ruleIds)
        } catch (error) {
          failImport(progress, error)
        } finally {
          saving.current = false
        }
      }
      const retry = (jobs: Saved['unsaved']) => async (next: Progress) => {
        const result = await retrySaves(store, jobs, next)
        if (result.added > 0) {
          notify({ tone: 'done', message: `문서 ${result.added}개를 저장했습니다`, details: [] })
        }
        return result
      }
      importQueue.current = importQueue.current.then(run)
    },
    [askTopicsOnce, failImport, notify, organize, queueAi, startProgress],
  )
  const queueSavesRef = useRef(queueSaves)
  useEffect(() => {
    queueSavesRef.current = queueSaves
  }, [queueSaves])

  const importDocuments = useCallback(
    (files: ScreenedFiles, mode: ImportMode) =>
      queueSaves(files.accepted.length, async (progress) => {
        const result = await importFiles(store, files, mode, {
          ...progress,
          onAiReady: (docIds) => queueAi(docIds, progress),
        })
        const notice = summarizeImport(result)
        // 모두 저장하지 못했으면 저장 실패 알림만 띄웁니다.
        if (notice.message) notify(notice)
        return result
      }),
    [notify, queueAi, queueSaves],
  )

  /** 지난번에 분석을 마치지 못한 문서를 이어서 합니다. 다른 창이 분석하고 있으면 그 창에 맡깁니다. */
  const resume = useCallback(async () => {
    const waiting = unfinished(await store.list())
    if (waiting.length === 0) return
    const idle = await navigator.locks.request('neuralforest-ai', { ifAvailable: true }, async (lock) => lock !== null)
    if (!idle) return
    const progress = startProgress(waiting.length)
    try {
      const { ruleIds: done, aiIds, interrupted } = await resumeAnalysis(store, progress)
      if (interrupted > 0) notify(summarizeInterrupted(interrupted))
      queueAi(aiIds, progress)
      if (done.length > 0) await organize(done)
      await askTopicsOnce(done)
    } catch (error) {
      failImport(progress, error)
    }
  }, [askTopicsOnce, failImport, notify, organize, queueAi, startProgress])

  const load = useCallback(
    async (next: DocumentStore, onError: LibraryStatus) => {
      store = next
      void fetchAvailability().then(setAvailability)
      try {
        if (isUnsorted(await store.list(), await store.packs())) await store.organize([]).catch(() => {})
        await refresh()
        setStatus('ready')
      } catch {
        setStatus(onError)
        return
      }
      await resume()
    },
    [refresh, resume],
  )

  const openSamples = useCallback(() => {
    setStatus('loading')
    return load(createMemoryStore(loadSamples, drawSamplePreview), 'samples_error')
  }, [load])

  /** 로그인했으면 보관함을, 아니면 시작 화면을 엽니다. */
  const openLibrary = useCallback(async () => {
    setStatus('checking')
    try {
      const response = await fetchLibrary()
      if (!response.ok) throw new Error()
      const me = (await response.json()) as { email: string | null; picture: string | null; library?: ServerLibrary }
      setEmail(me.email)
      setPicture(me.picture)
      if (me.email) await load(createRemoteStore(me.email, me.library), 'library_error')
      else {
        // 로그인이 끝난 PC에 첫 쪽 그림을 남기지 않습니다.
        void clearPreviews()
        setStatus('signed_out')
      }
    } catch {
      setStatus('library_error')
    }
  }, [load])

  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    void openLibrary()
  }, [openLibrary])

  // 저장하는 중에 창을 닫으면 원본을 잃으므로 한 번 묻습니다. 분석은 다음에 이어서 하므로 묻지 않습니다.
  useEffect(() => {
    if (!email) return
    const ask = (event: BeforeUnloadEvent) => {
      if (saving.current) event.preventDefault()
    }
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [email])

  const logout = useCallback(async () => {
    const response = await fetch('/api/auth/logout', { method: 'POST' }).catch(() => null)
    if (response?.ok) {
      await clearPreviews()
      window.location.assign('/')
    } else notify({ tone: 'warn', message: '로그아웃하지 못했습니다. 다시 눌러 주세요', details: [] })
  }, [notify])

  /** 태그를 고치고 목록을 새로 그립니다. 저장하지 못하면 알립니다. */
  const change = useCallback(
    async (work: () => Promise<unknown>) => {
      try {
        await work()
      } catch (error) {
        const message =
          error instanceof LoginRequiredError
            ? '로그인이 끝났습니다. 다시 로그인해 주세요'
            : '저장하지 못했습니다. 다시 해 주세요'
        notify({ tone: 'warn', message, details: [] })
      }
      await refresh()
    },
    [notify, refresh],
  )

  const loadPages = useCallback(
    async (docId: string) => {
      await store.loadPages(docId)
      await refresh()
    },
    [refresh],
  )
  const openOriginal = useCallback((doc: Pick<Doc, 'id' | 'file' | 'driveFileId'>) => store.openOriginal(doc), [])

  const searchBody = useCallback((query: string, signal: AbortSignal) => store.search(query, signal), [])

  /** 지우지 못했으면 false입니다. */
  const removeDocument = useCallback(
    async (docId: string, trashOriginal: boolean) => {
      const title = docs.find((d) => d.id === docId)?.title ?? ''
      let originalTrashed: boolean
      try {
        originalTrashed = (await store.remove(docId, trashOriginal)).originalTrashed
      } catch {
        return false
      }
      notify(
        originalTrashed
          ? { tone: 'done', message: '문서를 지웠습니다', details: [title] }
          : {
              tone: 'warn',
              message: '문서를 지웠지만, 원본은 구글 드라이브에 남아 있습니다',
              details: [`${title}: 드라이브에서 직접 지워 주세요`],
            },
      )
      await refresh()
      await organize([])
      return true
    },
    [docs, notify, organize, refresh],
  )

  /** 서버의 모든 기록을 지우고 시작 화면으로 갑니다. 실패하면 false입니다. */
  const deleteAccount = useCallback(async () => {
    const response = await fetch('/api/me', { method: 'DELETE' }).catch(() => null)
    if (!response?.ok) return false
    saving.current = false
    await clearPreviews()
    window.location.assign('/?login=deleted')
    return true
  }, [])

  const chooseTopics = useCallback(
    async (names: string[]) => {
      if (!topicRequest) return
      setTopicRequest(null)
      if (names.length === 0) return
      let tagged: number | null = null
      await change(async () => {
        await store.addTopics(names)
        tagged = await applyTopics(store, names, ruleIds.current.slice(topicRequest.from))
      })
      if (tagged) await organize(ruleIds.current.slice(topicRequest.from))
      if (tagged === 0) {
        notify({
          tone: 'warn',
          message: '고른 주제가 문서에 3번 이상 나오지 않아 태그를 붙이지 못했습니다',
          details: ['문서를 열어 직접 붙일 수 있습니다'],
        })
      }
    },
    [change, notify, organize, topicRequest],
  )

  const removeTag = useCallback(
    async (docId: string, name: string) => {
      await change(() => store.removeTag(docId, name))
      await organize([docId])
    },
    [change, organize],
  )

  const addTags = useCallback(
    async (docId: string, raw: string) => {
      const tags: Tag[] = parseTagInput(raw).map((name) => ({ name, source: 'manual' }))
      await change(() => store.addTags(docId, tags))
      await organize([docId])
    },
    [change, organize],
  )

  /** 이름을 비우면 든 카드팩의 이름으로 돌아갑니다. */
  const renamePack = useCallback(
    (packId: string, name: string) => change(() => store.updatePack(packId, { name: name.trim() || null })),
    [change],
  )
  const recolorPack = useCallback(
    (packId: string) =>
      change(async () => store.updatePack(packId, { color: nextColor(await store.packs(), packId) })),
    [change],
  )
  const pickHome = useCallback(
    (docId: string, name: string) => change(() => store.pickHome(docId, name)),
    [change],
  )
  const pickTier = useCallback(
    (docId: string, tier: Tier | null) => change(() => store.pickTier(docId, tier)),
    [change],
  )
  const loadPreview = useCallback((docId: string) => store.loadPreview(docId), [])

  const links = useMemo(() => buildLinks(docs), [docs])

  return {
    docs,
    packs,
    renamePack,
    recolorPack,
    pickHome,
    pickTier,
    loadPreview,
    links,
    status,
    analysis,
    toasts,
    topicRequest,
    availability,
    email,
    picture,
    openSamples,
    openLibrary,
    logout,
    loadPages,
    openOriginal,
    searchBody,
    removeDocument,
    deleteAccount,
    importDocuments,
    chooseTopics,
    removeTag,
    addTags,
    notify,
    dismissToast,
  }
}
