'use client'

import { useCallback, useMemo, useState } from 'react'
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
import { Toast } from '@/components/Toast'
import { TopBar, type View } from '@/components/TopBar'
import { filterDocs, getRelated, getTagCounts } from '@/lib/documents/rules'
import { useDocuments } from '@/lib/documents/use-documents'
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
  const [dialogOpen, setDialogOpen] = useState(false)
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
  const openDialog = useCallback(() => setDialogOpen(true), [])

  if (store.status !== 'ready') {
    return (
      <StartScreen
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenSamples={store.open}
        loading={store.status === 'loading'}
        failed={store.status === 'error'}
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
        onAdd={openDialog}
        theme={theme}
        onToggleTheme={toggleTheme}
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
            <EmptyLibrary onAdd={openDialog} />
          ) : view === 'docs' ? (
            <Reader doc={currentDoc} />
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

      <Toast toast={store.toast} onDismiss={store.dismissToast} />
      <AddDialog open={dialogOpen} onOpenChange={setDialogOpen} onImport={store.importDocuments} />
      <DropOverlay onDrop={openDialog} />
    </div>
  )
}
