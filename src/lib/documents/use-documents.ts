import { useCallback, useMemo, useRef, useState } from 'react'
import type { ScreenedFiles } from '@/lib/import/files'
import { fetchAvailability, sendTagRequest, unlock } from '@/lib/ai/client'
import type { Availability } from '@/lib/ai/contract'
import { createTagger } from '@/lib/ai/queue'
import { analyzeWithAi, applyTopics, importFiles, type ImportMode } from '@/lib/import/import-files'
import { suggestTopics } from '@/lib/import/rule-tags'
import { summarizeAi, summarizeImport, type Notice } from '@/lib/import/summary'
import { buildLinks, parseTagInput } from './rules'
import { loadSamples } from './samples'
import { createMemoryStore, type DocumentStore } from './store'
import type { Doc } from './types'

export interface ToastData extends Notice {
  id: number
}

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

// 페이즈 6에서 이 한 줄을 DB와 드라이브 저장소로 바꿉니다.
const store: DocumentStore = createMemoryStore(loadSamples)
const tag = createTagger(sendTagRequest)
let lastToastId = 0

export function useDocuments() {
  const [docs, setDocs] = useState<Doc[]>([])
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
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

  const refresh = useCallback(async () => setDocs(await store.list()), [])
  const notify = useCallback(
    (notice: Notice) => setToasts((list) => [...list, { ...notice, id: ++lastToastId }]),
    [],
  )
  const dismissToast = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), [])

  const open = useCallback(async () => {
    setStatus('loading')
    void fetchAvailability().then(setAvailability)
    try {
      await refresh()
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }, [refresh])

  /** 접근 키를 확인합니다. 맞으면 AI를 쓸 수 있는지 다시 묻습니다. */
  const unlockAi = useCallback(async (key: string) => {
    const result = await unlock(key)
    if (result === 'ok') setAvailability(await fetchAvailability())
    return result
  }, [])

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

  const importDocuments = useCallback(
    (files: ScreenedFiles, mode: ImportMode) => {
      let left = files.accepted.length
      setAnalysis((a) => ({ total: (a?.total ?? 0) + left, done: a?.done ?? 0 }))
      const finish = (count: number) => {
        if (count === 0) return
        left -= count
        setAnalysis((a) => a && (a.done + count >= a.total ? null : { ...a, done: a.done + count }))
      }
      const progress = { onChange: refresh, onFileDone: () => finish(1) }
      const fail = () => {
        finish(left)
        notify({ tone: 'warn', message: '문서를 넣는 중에 문제가 생겼습니다. 다시 넣어 주세요', details: [] })
      }

      // 넣는 중에 더 넣으면 뒤에 이어서 합니다.
      importQueue.current = importQueue.current.then(async () => {
        try {
          const result = await importFiles(store, files, mode, progress)
          notify(summarizeImport(result))
          if (result.aiIds.length > 0) {
            aiQueue.current = aiQueue.current.then(async () => {
              try {
                const ai = await analyzeWithAi(store, tag, result.aiIds, progress)
                summarizeAi(ai).forEach(notify)
                if (ai.stop === 'region') setAvailability('region')
                if (ai.stop === 'denied') setAvailability('locked')
                await askTopicsOnce(ai.ruleIds)
              } catch {
                fail()
              }
            })
          }
          await askTopicsOnce(result.ruleIds)
        } catch {
          fail()
        }
      })
    },
    [askTopicsOnce, notify, refresh],
  )

  const chooseTopics = useCallback(
    async (names: string[]) => {
      if (!topicRequest) return
      setTopicRequest(null)
      if (names.length === 0) return
      await store.addTopics(names)
      const tagged = await applyTopics(store, names, ruleIds.current.slice(topicRequest.from))
      await refresh()
      if (tagged === 0) {
        notify({
          tone: 'warn',
          message: '고른 주제가 문서에 3번 이상 나오지 않아 태그를 붙이지 못했습니다',
          details: ['오른쪽 패널에서 직접 붙일 수 있습니다'],
        })
      }
    },
    [notify, refresh, topicRequest],
  )

  const removeTag = useCallback(
    async (docId: string, name: string) => {
      await store.removeTag(docId, name)
      await refresh()
    },
    [refresh],
  )

  const addTags = useCallback(
    async (docId: string, raw: string) => {
      await store.addTags(
        docId,
        parseTagInput(raw).map((name) => ({ name, source: 'manual' })),
      )
      await refresh()
    },
    [refresh],
  )

  const links = useMemo(() => buildLinks(docs), [docs])

  return {
    docs,
    links,
    status,
    analysis,
    toasts,
    topicRequest,
    availability,
    unlockAi,
    open,
    importDocuments,
    chooseTopics,
    removeTag,
    addTags,
    notify,
    dismissToast,
  }
}
