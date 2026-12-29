import { useCallback, useEffect, useMemo, useState } from 'react'
import { demoAiTags, planDemoImport, type ImportMode } from './demo-import'
import { buildLinks, parseTagInput } from './rules'
import { loadSamples } from './samples'
import { createMemoryStore, type DocumentStore } from './store'
import type { Doc } from './types'

export interface ToastData {
  id: number
  tone: 'done' | 'warn'
  message: string
}

export interface AnalysisState {
  total: number
  done: number
  queue: string[]
  message: string
}

// 페이즈 6에서 이 한 줄을 DB와 드라이브 저장소로 바꿉니다.
const store: DocumentStore = createMemoryStore(loadSamples)

export function useDocuments() {
  const [docs, setDocs] = useState<Doc[]>([])
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [analysis, setAnalysis] = useState<AnalysisState | null>(null)
  const [toast, setToast] = useState<ToastData | null>(null)

  const refresh = useCallback(async () => setDocs(await store.list()), [])
  const showDone = (message: string) => setToast({ id: Date.now(), tone: 'done', message })

  const open = useCallback(async () => {
    setStatus('loading')
    try {
      await refresh()
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }, [refresh])

  const importDocuments = useCallback(
    async (mode: ImportMode) => {
      const { docs: added, message } = planDemoImport(await store.list(), mode, Date.now())
      await store.add(added)
      await refresh()
      if (mode === 'ai' && added.length > 0) {
        setToast(null)
        setAnalysis({ total: added.length, done: 0, queue: added.map((d) => d.id), message })
      } else {
        showDone(message)
      }
    },
    [refresh],
  )

  // 분석 흉내: 한 개씩 끝냅니다.
  useEffect(() => {
    if (!analysis) return
    const [id, ...rest] = analysis.queue
    const timer = window.setTimeout(async () => {
      await store.finishAnalysis(
        id,
        demoAiTags(id).map((name) => ({ name, source: 'ai' })),
      )
      await refresh()
      if (rest.length === 0) {
        setAnalysis(null)
        showDone(analysis.message)
      } else {
        setAnalysis({ ...analysis, done: analysis.done + 1, queue: rest })
      }
    }, 1800)
    return () => window.clearTimeout(timer)
  }, [analysis, refresh])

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

  const dismissToast = useCallback(() => setToast(null), [])
  const links = useMemo(() => buildLinks(docs), [docs])

  return { docs, links, status, analysis, toast, open, importDocuments, removeTag, addTags, dismissToast }
}
