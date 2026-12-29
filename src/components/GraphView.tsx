import { useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Doc, DocLink } from '@/lib/documents/types'
import { toGraphNodes } from '@/lib/graph-nodes'
import type { Theme } from '@/lib/theme'
import { cn } from '@/lib/utils'

const GraphCanvas = dynamic(() => import('@/components/GraphCanvas').then((m) => m.GraphCanvas), {
  ssr: false,
})

interface Props {
  docs: Doc[]
  links: DocLink[]
  theme: Theme
  currentId: string
  matchedIds: Set<string> | null
  onSelect: (id: string) => void
}

export function GraphView({ docs, links, theme, currentId, matchedIds, onSelect }: Props) {
  const nodes = useMemo(() => toGraphNodes(docs), [docs])
  const [showAll, setShowAll] = useState(false)
  const [percent, setPercent] = useState(100)
  const [zoomRequest, setZoomRequest] = useState<{ type: 'in' | 'out'; nonce: number } | null>(null)

  const zoom = (type: 'in' | 'out') => setZoomRequest({ type, nonce: Date.now() })
  const stepButton = 'size-8 rounded-md border-transparent bg-transparent text-sub hover:bg-hover hover:text-text'

  return (
    <div className="relative h-full overflow-hidden">
      <GraphCanvas
        nodes={nodes}
        links={links}
        theme={theme}
        currentId={currentId}
        matchedIds={matchedIds}
        showAllLabels={showAll}
        onSelect={onSelect}
        zoomRequest={zoomRequest}
        onZoomChange={setPercent}
        fitPadding={110}
      />

      <div className="pointer-events-none absolute bottom-5 left-5 flex items-center gap-3 text-xs text-sub">
        <svg width="34" height="10" viewBox="0 0 34 10" aria-hidden className="text-mauve">
          <line x1="0" y1="2" x2="34" y2="2" stroke="currentColor" strokeWidth="1" />
          <line x1="0" y1="7" x2="34" y2="7" stroke="currentColor" strokeWidth="3.4" />
        </svg>
        선이 굵을수록 겹치는 태그가 많습니다
      </div>

      <div className="absolute right-5 bottom-5 flex items-center gap-1 rounded-lg border border-line bg-raise p-1">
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
      </div>
    </div>
  )
}
