import { useCallback, useMemo, useRef, useState } from 'react'
import type { ScreenedFiles } from '@/lib/import/files'
import { applyTopics, importFiles } from '@/lib/import/import-files'
import { suggestTopics } from '@/lib/import/rule-tags'
import { summarizeImport, type Notice } from '@/lib/import/summary'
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
  /** 고른 주제를 붙여 볼 문서가 importedIds의 어디부터인지 */
  from: number
  words: string[]
}

// 페이즈 6에서 이 한 줄을 DB와 드라이브 저장소로 바꿉니다.
const store: DocumentStore = createMemoryStore(loadSamples)
let lastToastId = 0

export function useDocuments() {
  const [docs, setDocs] = useState<Doc[]>([])
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [analysis, setAnalysis] = useState<AnalysisState | null>(null)
  const [toasts, setToasts] = useState<ToastData[]>([])
  const [topicRequest, setTopicRequest] = useState<TopicRequest | null>(null)
  const queue = useRef(Promise.resolve())
  // 창이 떠 있는 동안 더 넣은 문서에도 고른 주제를 붙이려고 넣은 순서대로 모읍니다.
  const importedIds = useRef<string[]>([])

  const refresh = useCallback(async () => setDocs(await store.list()), [])
  const notify = useCallback(
    (notice: Notice) => setToasts((list) => [...list, { ...notice, id: ++lastToastId }]),
    [],
  )
  const dismissToast = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), [])

  const open = useCallback(async () => {
    setStatus('loading')
    try {
      await refresh()
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }, [refresh])

  /** 넣은 문서에 태그가 하나도 없으면, 처음 한 번만 주제를 묻습니다. (RT-04) */
  const askTopicsOnce = useCallback(async (docIds: string[]) => {
    if ((await store.getTopics()).asked) return
    const untagged = (await store.list()).filter(
      (d) => docIds.includes(d.id) && d.status === 'done' && d.tags.length === 0,
    )
    if (untagged.length === 0) return
    await store.markTopicsAsked()
    setTopicRequest({
      untagged: untagged.length,
      from: importedIds.current.length - docIds.length,
      words: suggestTopics(untagged),
    })
  }, [])

  const importDocuments = useCallback(
    (files: ScreenedFiles) => {
      const count = files.accepted.length
      setAnalysis((a) => ({ total: (a?.total ?? 0) + count, done: a?.done ?? 0 }))
      // 넣는 중에 더 넣으면 뒤에 이어서 합니다.
      queue.current = queue.current.then(async () => {
        let left = count
        const finishOne = () => {
          left--
          setAnalysis((a) => a && { ...a, done: a.done + 1 })
        }
        try {
          const result = await importFiles(store, files, { onChange: refresh, onFileDone: finishOne })
          notify(summarizeImport(result))
          importedIds.current.push(...result.ids)
          await askTopicsOnce(result.ids)
        } catch {
          notify({ tone: 'warn', message: '문서를 넣는 중에 문제가 생겼습니다. 다시 넣어 주세요', details: [] })
        } finally {
          while (left > 0) finishOne()
          setAnalysis((a) => (a && a.done >= a.total ? null : a))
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
      const tagged = await applyTopics(store, names, importedIds.current.slice(topicRequest.from))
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
    open,
    importDocuments,
    chooseTopics,
    removeTag,
    addTags,
    notify,
    dismissToast,
  }
}
