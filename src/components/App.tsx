'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AddDialog } from '@/components/AddDialog'
import { DropOverlay } from '@/components/DropOverlay'
import { EmptyLibrary } from '@/components/EmptyLibrary'
import { FindPanel } from '@/components/FindPanel'
import { GraphView } from '@/components/GraphView'
import { InfoPanel } from '@/components/InfoPanel'
import { NarrowNotice } from '@/components/NarrowNotice'
import { Reader } from '@/components/Reader'
import { StartScreen } from '@/components/StartScreen'
import { StatusBar } from '@/components/StatusBar'
import { ToastList } from '@/components/ToastList'
import { TopicDialog } from '@/components/TopicDialog'
import { TopBar, type View } from '@/components/TopBar'
import { filterDocs, getRelated, getTagCounts } from '@/lib/documents/rules'
import { useDocuments } from '@/lib/documents/use-documents'
import { filesFromDrop, screenFiles, type ScreenedFiles } from '@/lib/import/files'
import { summarizeImport } from '@/lib/import/summary'
import { createGraphLayout } from '@/lib/graph/layout'
import { useTheme } from '@/lib/theme'

export default function App() {
  return (
    <>
      <div className="h-full max-[860px]:hidden">
        <Workspace />
      </div>
      <NarrowNotice />
    </>
  )
}

function Workspace() {
  const store = useDocuments()
  const { theme, toggleTheme } = useTheme()

  const [view, setView] = useState<View>('docs')
  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(true)
  const [pendingFiles, setPendingFiles] = useState<ScreenedFiles | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  // 그래프를 닫아도 점의 자리를 기억합니다.
  const [layout] = useState(createGraphLayout)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [selectedTags, setSelectedTags] = useState<string[]>([])

  const { docs, links } = store
  const visibleDocs = useMemo(() => filterDocs(docs, query, selectedTags), [docs, query, selectedTags])
  const tagCounts = useMemo(() => getTagCounts(docs), [docs])
  const filtering = query.trim() !== '' || selectedTags.length > 0
  const matchedIds = useMemo(
    () => (filtering ? new Set(visibleDocs.map((d) => d.id)) : null),
    [filtering, visibleDocs],
  )

  const currentDoc = docs.find((d) => d.id === selectedId) ?? docs.at(0)
  const related = useMemo(() => (currentDoc ? getRelated(docs, currentDoc.id) : []), [docs, currentDoc])

  const toggleTag = useCallback(
    (name: string) =>
      setSelectedTags((tags) => (tags.includes(name) ? tags.filter((t) => t !== name) : [...tags, name])),
    [],
  )
  const clearFilters = useCallback(() => {
    setQuery('')
    setSelectedTags([])
  }, [])
  const openFromGraph = useCallback((id: string) => {
    setSelectedId(id)
    setView('docs')
  }, [])
  const { notify } = store
  const receiveFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0) return
      const screened = screenFiles(files)
      if (screened.accepted.length > 0) {
        setPendingFiles(screened)
      } else {
        // 넣을 파일이 하나도 없으면 묻지 않고 이유만 알립니다. (IN-05)
        notify(summarizeImport({ added: 0, duplicates: 0, excluded: screened.excluded, unreadable: [] }))
      }
    },
    [notify],
  )
  const receiveDrop = useCallback(
    async (data: DataTransfer) => receiveFiles(await filesFromDrop(data)),
    [receiveFiles],
  )
  // 로그인에 실패하고 돌아왔으면 이유를 기억하고 주소에서 뺍니다.
  const [loginError, setLoginError] = useState<string | null>(null)
  useEffect(() => {
    const reason = new URLSearchParams(window.location.search).get('login')
    if (!reason) return
    window.history.replaceState(null, '', window.location.pathname)
    queueMicrotask(() => setLoginError(reason))
  }, [])
  const pickFiles = useCallback(() => fileInput.current?.click(), [])

  if (store.status !== 'ready') {
    return (
      <StartScreen
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenSamples={store.openSamples}
        onRetry={store.openLibrary}
        status={store.status}
        loginError={loginError}
      />
    )
  }

  return (
    <div className="flex h-full flex-col bg-bg">
      <TopBar
        view={view}
        onViewChange={setView}
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        hasRightPanel={view === 'docs' && currentDoc !== undefined}
        onToggleLeft={() => setLeftOpen((v) => !v)}
        onToggleRight={() => setRightOpen((v) => !v)}
        onAdd={pickFiles}
        theme={theme}
        onToggleTheme={toggleTheme}
        email={store.email}
        onLogout={store.logout}
      />

      <div className="flex min-h-0 flex-1">
        {leftOpen && (
          <FindPanel
            allDocs={docs}
            docs={visibleDocs}
            tagCounts={tagCounts}
            query={query}
            onQueryChange={setQuery}
            selectedTags={selectedTags}
            onToggleTag={toggleTag}
            onClearFilters={clearFilters}
            selectedId={currentDoc?.id}
            onSelect={setSelectedId}
            className="max-md:absolute max-md:inset-y-12 max-md:bottom-7 max-md:z-20 max-md:shadow-none"
          />
        )}

        <main className="relative min-w-0 flex-1">
          {!currentDoc ? (
            <EmptyLibrary onAdd={pickFiles} />
          ) : view === 'docs' ? (
            <Reader
              key={currentDoc.id}
              doc={currentDoc}
              onLoadPages={store.loadPages}
              onOpenOriginal={store.openOriginal}
            />
          ) : (
            <GraphView
              docs={docs}
              links={links}
              layout={layout}
              theme={theme}
              currentId={currentDoc.id}
              matchedIds={matchedIds}
              onOpen={openFromGraph}
            />
          )}
        </main>

        {currentDoc && view === 'docs' && rightOpen && (
          <InfoPanel
            key={currentDoc.id}
            doc={currentDoc}
            related={related}
            onSelect={setSelectedId}
            onRemoveTag={(name) => store.removeTag(currentDoc.id, name)}
            onAddTags={(raw) => store.addTags(currentDoc.id, raw)}
            className="max-lg:hidden"
          />
        )}
      </div>

      <StatusBar docCount={docs.length} linkCount={links.length} analysis={store.analysis} />

      <input
        ref={fileInput}
        type="file"
        multiple
        accept=".pdf,.md"
        hidden
        onChange={(event) => {
          receiveFiles([...(event.target.files ?? [])])
          // 같은 파일을 다시 골라도 알 수 있게 비웁니다.
          event.target.value = ''
        }}
      />
      <ToastList toasts={store.toasts} onDismiss={store.dismissToast} />
      <AddDialog
        files={pendingFiles}
        availability={store.availability}
        persistent={store.email !== null}
        onClose={() => setPendingFiles(null)}
        onImport={store.importDocuments}
      />
      {store.topicRequest && !pendingFiles && (
        <TopicDialog request={store.topicRequest} onChoose={store.chooseTopics} />
      )}
      <DropOverlay onDrop={receiveDrop} disabled={pendingFiles !== null || store.topicRequest !== null} />
    </div>
  )
}
