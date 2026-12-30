import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import dynamic from 'next/dynamic'
import { Maximize, Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Doc, DocLink } from '@/lib/documents/types'
import type { GraphLayout } from '@/lib/graph/layout'
import { CardFace, frameStyle, type CardLook } from '@/components/Card'
import type { Origin } from '@/components/DocumentSheet'
import type { GraphCanvasHandle, ZoomRequest } from '@/components/GraphCanvas'
import { placePeek, type Peek } from '@/lib/graph/peek'
import { CARD } from '@/lib/packs/card'
import type { Theme } from '@/lib/theme'
import { cn } from '@/lib/utils'

const GraphCanvas = dynamic(() => import('@/components/GraphCanvas').then((m) => m.GraphCanvas), {
  ssr: false,
})

/** 점 위를 지나가기만 할 때 카드가 번쩍이지 않게 기다리는 시간 */
const PEEK_WAIT = 130

export interface GraphViewHandle {
  /** 떠 있는 카드의 자리. 없으면 점의 자리입니다. */
  originOf: (docId: string) => Origin | null
  /** 문서를 닫을 때 돌아갈 점의 자리 */
  nodeOf: (docId: string) => Origin | null
  focus: (docId: string) => void
}

interface Props {
  ref: Ref<GraphViewHandle>
  docs: Doc[]
  links: DocLink[]
  layout: GraphLayout
  theme: Theme
  currentId: string
  matchedIds: Set<string> | null
  onOpen: (id: string) => void
  looks: ReadonlyMap<string, CardLook>
  /** 마우스를 올렸거나 키보드로 고른 문서 */
  peekId: string | null
  onPeek: (id: string | null) => void
  docOpen: boolean
}

export function GraphView({
  ref,
  docs,
  links,
  layout,
  theme,
  currentId,
  matchedIds,
  onOpen,
  looks,
  peekId,
  onPeek,
  docOpen,
}: Props) {
  const wrapper = useRef<HTMLDivElement>(null)
  const canvas = useRef<GraphCanvasHandle>(null)
  const [popped, setPopped] = useState<{ id: string; at: Peek } | null>(null)
  const [moves, setMoves] = useState(0)
  const showing = popped !== null && popped.id === peekId && !docOpen ? popped : null

  // 0.13초 머무르면 그 문서의 카드가 옆에 뜹니다. 화면을 옮기면 자리를 다시 잡습니다.
  useEffect(() => {
    if (peekId === null || docOpen) return
    const timer = setTimeout(() => {
      const at = canvas.current?.locate(peekId)
      const element = wrapper.current
      if (!at || !element) return
      const related = new Set(links.flatMap((l) => (l.source === peekId ? l.target : l.target === peekId ? l.source : [])))
      const others = docs.flatMap(({ id }) => {
        const place = id === peekId ? null : canvas.current?.locate(id)
        return place ? [{ x: place.x, y: place.y, related: related.has(id) }] : []
      })
      setPopped({
        id: peekId,
        at: placePeek(at, others, { width: element.clientWidth, height: element.clientHeight }, at.radius),
      })
    }, PEEK_WAIT)
    return () => clearTimeout(timer)
  }, [peekId, docOpen, docs, links, moves])

  useImperativeHandle(ref, () => {
    const nodeOf = (docId: string) => {
      const at = canvas.current?.locate(docId)
      return at ? { x: at.x, y: at.y, s: 0.1 } : null
    }
    return {
      nodeOf,
      originOf(docId) {
        if (showing?.id !== docId) return nodeOf(docId)
        const { x, y, s } = showing.at
        return { x: x + (CARD.width * s) / 2, y: y + (CARD.height * s) / 2, s }
      },
      focus: (docId) => canvas.current?.focus(docId),
    }
  }, [showing])

  const card = showing && looks.get(showing.id)
  const nodes = useMemo(() => {
    const positions = layout.update(
      docs.map((d) => d.id),
      links,
    )
    return docs.map(({ id, title }) => ({ id, title, ...(positions.get(id) ?? { x: 0, y: 0 }) }))
  }, [docs, links, layout])
  const [showAll, setShowAll] = useState(false)
  const [percent, setPercent] = useState(100)
  const [zoomRequest, setZoomRequest] = useState<ZoomRequest | null>(null)

  const zoom = (type: ZoomRequest['type']) => setZoomRequest({ type, nonce: Date.now() })
  const stepButton = 'size-8 rounded-md border-transparent bg-transparent text-sub hover:bg-hover hover:text-text'

  return (
    <div ref={wrapper} className="absolute inset-0 overflow-hidden">
      <div data-world className="absolute inset-0 will-change-transform">
        <GraphCanvas
          ref={canvas}
          peekId={peekId}
          onPeek={onPeek}
          poppedId={showing?.id ?? null}
          onMove={() => setMoves((n) => n + 1)}
          nodes={nodes}
          links={links}
          theme={theme}
          currentId={currentId}
          matchedIds={matchedIds}
          showAllLabels={showAll}
          onOpen={onOpen}
          zoomRequest={zoomRequest}
          onZoomChange={setPercent}
          fitPadding={110}
        />
      </div>
      {showing && card && (
        <div
          aria-hidden
          data-peek
          className="pointer-events-none absolute top-0 left-0 z-10 origin-top-left"
          style={{ transform: `translate(${showing.at.x}px, ${showing.at.y}px) scale(${showing.at.s})` }}
        >
          <div
            key={showing.id}
            className="relative h-[344px] w-[232px] animate-[card-pop_.26s_cubic-bezier(.32,.72,0,1)] overflow-hidden rounded-[14px] text-text shadow-[var(--card-shadow)]"
            style={{ ...frameStyle(card.tier), transformOrigin: showing.at.from }}
          >
            <CardFace {...card} />
          </div>
        </div>
      )}

      <div data-chrome className="pointer-events-none absolute bottom-5 left-5 flex items-center gap-3 text-xs text-sub">
        <svg width="34" height="10" viewBox="0 0 34 10" aria-hidden className="text-mauve">
          <line x1="0" y1="2" x2="34" y2="2" stroke="currentColor" strokeWidth="1" />
          <line x1="0" y1="7" x2="34" y2="7" stroke="currentColor" strokeWidth="3.4" />
        </svg>
        선이 굵을수록 겹치는 태그가 많습니다
      </div>

      <div data-chrome className="absolute right-5 bottom-5 flex items-center gap-1 rounded-lg border border-line bg-raise p-1">
        <Button
          variant="ghost"
          aria-pressed={showAll}
          onClick={() => setShowAll((v) => !v)}
          className={cn(
            'h-8 rounded-md px-3 text-xs hover:bg-hover',
            showAll ? 'bg-selected text-accent-text' : 'text-sub',
          )}
        >
          제목 모두 보기
        </Button>
        <Button variant="ghost" className={stepButton} onClick={() => zoom('out')} aria-label="축소">
          <Minus aria-hidden />
        </Button>
        <span className="w-12 text-center text-xs text-sub" aria-live="polite">
          {percent}%
        </span>
        <Button variant="ghost" className={stepButton} onClick={() => zoom('in')} aria-label="확대">
          <Plus aria-hidden />
        </Button>
        <Button
          variant="ghost"
          className={stepButton}
          onClick={() => zoom('fit')}
          aria-label="화면에 맞추기"
          title="화면에 맞추기"
        >
          <Maximize aria-hidden />
        </Button>
      </div>
    </div>
  )
}
