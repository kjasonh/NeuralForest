'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CardLook } from '@/components/Card'
import { DocumentSheet, type Origin } from '@/components/DocumentSheet'
import { AddDialog } from '@/components/AddDialog'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { DropOverlay } from '@/components/DropOverlay'
import { EmptyLibrary } from '@/components/EmptyLibrary'
import { FindPanel } from '@/components/FindPanel'
import { GraphView, type GraphViewHandle } from '@/components/GraphView'
import { InfoPanel } from '@/components/InfoPanel'
import { NarrowNotice } from '@/components/NarrowNotice'
import { PackView, type PackViewHandle } from '@/components/PackView'
import { StartScreen } from '@/components/StartScreen'
import { StatusBar } from '@/components/StatusBar'
import { ToastList } from '@/components/ToastList'
import { TopicDialog } from '@/components/TopicDialog'
import { TopBar, type View } from '@/components/TopBar'
import { filterDocs, getRelated, getTagCounts } from '@/lib/documents/rules'
import { useBodySearch } from '@/lib/documents/use-body-search'
import { useDocuments } from '@/lib/documents/use-documents'
import { PreviewContext } from '@/lib/documents/use-preview'
import { DriveError } from '@/lib/drive/client'
import { pickDriveFiles } from '@/lib/drive/picker'
import { filesFromDrop, screenFiles, type Incoming, type ScreenedFiles } from '@/lib/import/files'
import { summarizeImport } from '@/lib/import/summary'
import { createIndex, goBack, prune, startAt, type Explore, type GraphIndex, type Start } from '@/lib/graph/explore'
import { createSceneLayout } from '@/lib/graph/layout'
import { homeKey, isTop, navTo, parentOf, resolveNav, splitKey, TOP, type Nav } from '@/lib/packs/layout'
import { buildPackModel, coreScores, tiers } from '@/lib/packs/rules'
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

  const [view, setView] = useState<View>('packs')
  const [leftOpen, setLeftOpen] = useState(true)
  const [pendingFiles, setPendingFiles] = useState<ScreenedFiles | null>(null)
  /** 드라이브의 파일 선택 창을 여는 중이거나 열려 있는지 */
  const [drivePicker, setDrivePicker] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  // 그래프를 닫아도 점의 자리를 기억합니다.
  const [layout] = useState(createSceneLayout)
  const [wantedExplore, setExplore] = useState<Explore | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [selectedTags, setSelectedTags] = useState<string[]>([])

  const { docs, links, packs } = store
  const stage = useRef<HTMLElement>(null)
  const packView = useRef<PackViewHandle>(null)
  const graphView = useRef<GraphViewHandle>(null)
  const [wantedNav, setNav] = useState<Nav>(TOP)
  const [showAll, setShowAll] = useState(true)
  const [peekId, setPeekId] = useState<string | null>(null)
  // 열린 문서. key는 카드의 자리이고, origin은 그래프에서 커지기 시작한 자리입니다.
  const [open, setOpen] = useState<{ key: string; origin: Origin | null; closing: boolean } | null>(null)

  const model = useMemo(() => buildPackModel(docs, packs), [docs, packs])
  const nav = useMemo(() => resolveNav(wantedNav, model), [wantedNav, model])
  const scores = useMemo(() => coreScores(docs, links), [docs, links])
  const autoTiers = useMemo(() => tiers(scores), [scores])
  const looks = useMemo(() => {
    const degree = new Map<string, number>()
    for (const { source, target } of links) {
      degree.set(source, (degree.get(source) ?? 0) + 1)
      degree.set(target, (degree.get(target) ?? 0) + 1)
    }
    return new Map(
      docs.map((doc): [string, CardLook] => {
        const home = model.homes.get(doc.id)?.name
        return [
          doc.id,
          {
            doc,
            home,
            degree: degree.get(doc.id) ?? 0,
            tier: doc.tierPick ?? autoTiers.get(doc.id) ?? 4,
            color: home === undefined ? null : model.groupOf.get(home)!.color,
          },
        ]
      }),
    )
  }, [docs, links, model, autoTiers])
  // 문서의 이웃은 그래프를 처음 볼 때 한 번만 모읍니다.
  const getIndex = useMemo(() => {
    let made: GraphIndex | null = null
    return () => (made ??= createIndex(docs, links, model.packs, model.homes))
  }, [docs, links, model])
  const index = view === 'graph' ? getIndex() : null
  const explore = useMemo(() => {
    if (!index || docs.length === 0) return null
    const kept = wantedExplore && prune(index, wantedExplore)
    if (kept) return kept
    const biggest = [...model.packs].reduce<[string, unknown[]] | null>((a, b) => (a && a[1].length >= b[1].length ? a : b), null)
    return startAt(index, biggest ? { tag: biggest[0] } : { doc: docs[0].id })
  }, [index, wantedExplore, model, docs])
  const search = useBodySearch(query, store.searchBody, store.email !== null)
  const visibleDocs = useMemo(
    () => filterDocs(docs, query, selectedTags, search.hits),
    [docs, query, selectedTags, search.hits],
  )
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
  const { notify } = store
  const receiveFiles = useCallback(
    (files: Incoming[]) => {
      if (files.length === 0) return
      const linked = docs.flatMap((d) => (d.driveFileId && !d.unsaved ? [d.driveFileId] : []))
      const screened = screenFiles(files, new Set(linked))
      if (screened.accepted.length > 0) {
        setPendingFiles(screened)
      } else {
        // 넣을 파일이 하나도 없으면 묻지 않고 이유만 알립니다. (IN-05)
        notify(summarizeImport({ added: 0, duplicates: 0, excluded: screened.excluded, unreadable: [] }))
      }
    },
    [docs, notify],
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

  // 열린 문서의 태그가 바뀌어 그 팩에서 빠졌으면 대표 팩의 카드로 돌아갑니다.
  const openPlace = open && splitKey(open.key)
  const openLook = openPlace && looks.get(openPlace.docId)
  const openKey =
    !openLook || !openPlace
      ? null
      : openPlace.tag !== '' && model.packs.get(openPlace.tag)?.includes(openLook.doc)
        ? open.key
        : homeKey(model, openPlace.docId)

  const openCard = (key: string) => {
    setSelectedId(splitKey(key).docId)
    setOpen({ key, origin: null, closing: false })
  }
  const exploreFrom = (from: Start) => {
    setExplore(startAt(getIndex(), from))
    if ('doc' in from) setSelectedId(from.doc)
    setView('graph')
    setOpen(null)
    setPeekId(null)
  }
  const changeExplore = (next: Explore) => {
    setExplore(next)
    if (next.center !== null) setSelectedId(next.center)
  }
  /** 관련 문서와 그래프에서 엽니다. 카드팩을 보고 있으면 그 문서의 팩으로 갑니다. */
  const openDoc = (id: string) => {
    if (view === 'packs') {
      setNav(navTo(model, id))
      openCard(homeKey(model, id))
      return
    }
    setSelectedId(id)
    setOpen({ key: homeKey(model, id), origin: graphView.current?.originOf(id) ?? null, closing: false })
    setPeekId(null)
  }
  const closeDoc = useCallback(() => setOpen((now) => now && { ...now, closing: true }), [])
  const finishClosing = () => {
    const key = openKey
    const inside = stage.current?.contains(document.activeElement) || document.activeElement === document.body
    setOpen(null)
    if (key === null || !inside) return
    // 카드가 다시 보인 뒤에 초점을 돌려줍니다.
    requestAnimationFrame(() => {
      if (view === 'packs') packView.current?.focus(key)
      else graphView.current?.focus(splitKey(key).docId)
    })
  }
  const changeView = (next: View) => {
    if (next === view) return
    // 카드팩에서 보던 것에서 이어 갑니다. 이미 펼친 곳에 있으면 그대로 둡니다.
    if (next === 'graph') {
      if (nav.pack !== null) return exploreFrom({ tag: nav.pack })
      if (selectedId !== null && currentDoc?.id === selectedId && !wantedExplore?.shown.has(selectedId)) return exploreFrom({ doc: selectedId })
    }
    setView(next)
    setOpen(null)
    setPeekId(null)
  }

  // Esc는 문서, 카드팩, 큰 팩의 순서로 닫습니다. 이름 바꾸기와 창은 각자 먼저 처리합니다.
  const [deleting, setDeleting] = useState<'account' | { docId: string; title: string; original: boolean; linked: boolean; trash: boolean } | null>(null)
  const busy = pendingFiles !== null || store.topicRequest !== null || deleting !== null || drivePicker
  useEffect(() => {
    if (busy) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      const target = event.target as Element
      if (openKey !== null) closeDoc()
      else if (view === 'packs' && !isTop(nav) && !target.closest('input, [role=menu]')) setNav(parentOf(nav))
      else if (view === 'graph' && explore && explore.trail.length > 0 && !target.closest('input, [role=menu]')) changeExplore(goBack(explore))
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, openKey, closeDoc, view, nav, explore])

  const addFromDrive = async () => {
    setDrivePicker(true)
    try {
      receiveFiles(await pickDriveFiles())
    } catch (error) {
      const disconnected = error instanceof DriveError && error.reason === 'disconnected'
      notify(
        {
          tone: 'warn',
          message: disconnected
            ? '구글 드라이브 연결이 끊겼습니다. 다시 로그인해 주세요'
            : '구글 드라이브를 열지 못했습니다. 다시 눌러 주세요',
          details: [],
        },
        disconnected ? { label: '다시 로그인', run: () => window.location.assign('/api/auth/login') } : undefined,
      )
    } finally {
      setDrivePicker(false)
    }
  }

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
    <PreviewContext value={store.loadPreview}>
    <div className="flex h-full flex-col bg-bg">
      <TopBar
        view={view}
        onViewChange={changeView}
        leftOpen={leftOpen}
        onToggleLeft={() => setLeftOpen((v) => !v)}
        onAdd={pickFiles}
        onAddFromDrive={store.email === null ? null : addFromDrive}
        openingDrive={drivePicker}
        theme={theme}
        onToggleTheme={toggleTheme}
        email={store.email}
        picture={store.picture}
        onLogout={store.logout}
        onDeleteAccount={() => setDeleting('account')}
      />

      <div className="flex min-h-0 flex-1">
        {leftOpen && (
          <FindPanel
            allDocs={docs}
            docs={visibleDocs}
            tagCounts={tagCounts}
            query={query}
            hits={search.hits}
            searchState={search.state}
            onQueryChange={setQuery}
            selectedTags={selectedTags}
            onToggleTag={toggleTag}
            onClearFilters={clearFilters}
            selectedId={currentDoc?.id}
            onSelect={view === 'graph' && openKey === null ? (id) => exploreFrom({ doc: id }) : openDoc}
            onPeek={view === 'graph' ? setPeekId : undefined}
            className="max-md:absolute max-md:inset-y-12 max-md:bottom-7 max-md:z-20 max-md:shadow-none"
          />
        )}

        <section ref={stage} aria-label="가운데 칸" className="relative isolate min-w-0 flex-1 overflow-hidden">
          {/* 문서를 열면 뒤의 카드와 점은 누르거나 초점을 줄 수 없습니다. */}
          <div inert={openKey !== null} className="absolute inset-0">
            {!currentDoc ? (
              <EmptyLibrary onAdd={pickFiles} onAddFromDrive={store.email === null ? null : addFromDrive} />
            ) : view === 'packs' ? (
              <PackView
                ref={packView}
                model={model}
                looks={looks}
                matched={matchedIds}
                nav={nav}
                onNav={setNav}
                showAll={showAll}
                onToggleShowAll={() => setShowAll((v) => !v)}
                openKey={openKey}
                onOpen={openCard}
                onRename={store.renamePack}
                onRecolor={store.recolorPack}
                onExplore={(tag) => exploreFrom({ tag })}
              />
            ) : index && explore ? (
              <GraphView
                ref={graphView}
                index={index}
                now={explore}
                onChange={changeExplore}
                layout={layout}
                model={model}
                matched={matchedIds}
                onOpen={openDoc}
                looks={looks}
                peekId={peekId}
                onPeek={setPeekId}
                docOpen={openKey !== null}
              />
            ) : null}
          </div>
          {open && openKey !== null && openLook && (
            <DocumentSheet
              look={openLook}
              here={splitKey(openKey).tag}
              stage={stage}
              origin={(closing) =>
                view === 'packs'
                  ? (packView.current?.originOf(openKey) ?? null)
                  : closing
                    ? (graphView.current?.nodeOf(openLook.doc.id) ?? null)
                    : open.origin
              }
              closing={open.closing}
              onClose={closeDoc}
              onClosed={finishClosing}
              onCover={(covered) => packView.current?.hide(covered ? openKey : null)}
              onLoadPages={store.loadPages}
              onOpenOriginal={store.openOriginal}
            >
              <InfoPanel
                key={openLook.doc.id}
                doc={openLook.doc}
                related={related}
                onSelect={openDoc}
                onRemoveTag={(name) => store.removeTag(openLook.doc.id, name)}
                onAddTags={(raw) => store.addTags(openLook.doc.id, raw)}
                packs={{
                  autoTier: autoTiers.get(openLook.doc.id) ?? 4,
                  score: scores.get(openLook.doc.id) ?? 0,
                  rank: [...scores.values()].filter((n) => n > (scores.get(openLook.doc.id) ?? 0)).length + 1,
                  docCount: docs.length,
                  packs: openLook.doc.tags.map((t) => t.name).filter((name) => model.packs.has(name)),
                  home: openLook.home,
                  why: model.homes.get(openLook.doc.id)?.why,
                }}
                onPickTier={(tier) => store.pickTier(openLook.doc.id, tier)}
                onPickHome={(name) => store.pickHome(openLook.doc.id, name)}
                onClose={closeDoc}
                canDelete={openLook.doc.unsaved === true || openLook.doc.status !== 'analyzing' || store.analysis === null}
                onDelete={() =>
                  setDeleting({
                    docId: openLook.doc.id,
                    title: openLook.doc.title,
                    original: Boolean(openLook.doc.driveFileId),
                    linked: Boolean(openLook.doc.driveLinked),
                    trash: false,
                  })
                }
              />
            </DocumentSheet>
          )}
        </section>

      </div>

      <StatusBar
        docCount={docs.length}
        linkCount={links.length}
        packs={view === 'packs' ? { big: model.groups.length, card: model.packs.size } : undefined}
        analysis={store.analysis}
      />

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
      {deleting === 'account' && (
        <ConfirmDialog
          title="계정을 지울까요?"
          confirmLabel="계정 지우기"
          onConfirm={store.deleteAccount}
          onClose={() => setDeleting(null)}
        >
          <p>
            <b className="text-text">지워지는 것:</b> 문서 {docs.length}개의 글자, 태그, 한 줄 설명, 첫 쪽 그림, 카드팩, 이메일을
            비롯해 서버에 있는 모든 기록. 되돌릴 수 없습니다.
          </p>
          <p>
            <b className="text-text">남는 것:</b> 내 구글 드라이브에 있는 원본. 필요 없으면 드라이브에서 직접 지워 주세요.
          </p>
        </ConfirmDialog>
      )}
      {deleting !== null && deleting !== 'account' && (
        <ConfirmDialog
          title={`'${deleting.title}'을(를) 지울까요?`}
          confirmLabel="문서 지우기"
          onConfirm={() => store.removeDocument(deleting.docId, deleting.trash)}
          onClose={() => setDeleting(null)}
        >
          {store.email === null ? (
            <p>체험 중인 목록에서만 사라집니다. 새로고침하면 처음으로 돌아갑니다.</p>
          ) : (
            <>
              <p>
                <b className="text-text">지워지는 것:</b> 서버에 저장한 글자, 태그, 한 줄 설명, 첫 쪽 그림. 되돌릴 수 없습니다.
              </p>
              {deleting.original && (
                <>
                  <p>
                    <b className="text-text">{deleting.trash ? '휴지통으로 가는 것:' : '남는 것:'}</b> 내 구글 드라이브의 원본.
                  </p>
                  {!deleting.linked && (
                    <label className="mt-1 flex cursor-pointer items-start gap-2 text-text">
                      <input
                        type="checkbox"
                        checked={deleting.trash}
                        onChange={(event) => setDeleting({ ...deleting, trash: event.target.checked })}
                        className="mt-[3px] size-4 shrink-0 accent-rose"
                      />
                      드라이브의 원본도 휴지통으로 옮기기 (30일 안에는 되살릴 수 있습니다)
                    </label>
                  )}
                </>
              )}
            </>
          )}
        </ConfirmDialog>
      )}
      <DropOverlay onDrop={receiveDrop} disabled={busy} />
    </div>
    </PreviewContext>
  )
}
