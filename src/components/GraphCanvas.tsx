import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import ForceGraph2D, { type ForceGraphMethods } from 'react-force-graph-2d'
import type { DocLink } from '@/lib/documents/types'
import { nextNodeId } from '@/lib/graph/navigate'
import type { GraphNode, NodeTone } from '@/lib/graph/types'
import type { Theme } from '@/lib/theme'

interface GNode {
  id: string
  title: string
  tone?: NodeTone
  degree: number
  fx: number
  fy: number
  x?: number
  y?: number
}

interface GLink {
  source: string | GNode
  target: string | GNode
  weight: number
}

interface Palette {
  node: string
  related: string
  rose: string
  pink: string
  peach: string
  sage: string
  mauve: string
  text: string
  sub: string
  bg: string
}

function readPalette(): Palette {
  const style = getComputedStyle(document.documentElement)
  const read = (name: string) => style.getPropertyValue(name).trim()
  return {
    node: read('--node'),
    related: read('--related'),
    rose: read('--rose'),
    pink: read('--pink'),
    peach: read('--peach'),
    sage: read('--sage'),
    mauve: read('--mauve'),
    text: read('--text'),
    sub: read('--sub'),
    bg: read('--bg'),
  }
}

const FONT = "'IBM Plex Sans KR', system-ui, sans-serif"
const MAX_FIT_ZOOM = 1.6
const MAX_LABEL = 24
const shorten = (title: string) => (title.length > MAX_LABEL ? `${title.slice(0, MAX_LABEL)}…` : title)
const radiusOf = (degree: number) => 5 + degree * 1.8
const endId = (end: string | GNode) => (typeof end === 'object' ? end.id : end)

export interface ZoomRequest {
  type: 'in' | 'out' | 'fit'
  nonce: number
}

interface Props {
  nodes: GraphNode[]
  links: DocLink[]
  theme: Theme
  currentId?: string
  matchedIds?: Set<string> | null
  showAllLabels?: boolean
  /** 점을 누르거나 키보드로 골라 Enter를 눌렀을 때 */
  onOpen?: (id: string) => void
  /** 시작 화면 장식용: 움직이거나 눌러지지 않고, 이름표도 없습니다. */
  decorative?: boolean
  fitPadding?: number
  zoomRequest?: ZoomRequest | null
  onZoomChange?: (percent: number) => void
}

export function GraphCanvas({
  nodes: graphNodes,
  links,
  theme,
  currentId,
  matchedIds = null,
  showAllLabels = false,
  onOpen,
  decorative = false,
  fitPadding = 80,
  zoomRequest = null,
  onZoomChange,
}: Props) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const graphRef = useRef<ForceGraphMethods<GNode, GLink> | undefined>(undefined)
  const fitZoom = useRef(0)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const optionId = useId()
  // 키보드로 고른 점. 그래프에 키보드 초점이 있을 때만 표시합니다.
  const [focusId, setFocusId] = useState<string | null>(null)
  const [hoverId, setHoverId] = useState<string | null>(null)

  // eslint-disable-next-line react-hooks/exhaustive-deps -- 테마가 바뀔 때 CSS 변수를 다시 읽습니다.
  const palette = useMemo(readPalette, [theme])

  const data = useMemo(() => {
    const degree = new Map<string, number>()
    for (const link of links) {
      degree.set(link.source, (degree.get(link.source) ?? 0) + 1)
      degree.set(link.target, (degree.get(link.target) ?? 0) + 1)
    }
    const nodes: GNode[] = graphNodes.map((d) => ({
      id: d.id,
      title: d.title,
      tone: d.tone,
      degree: degree.get(d.id) ?? 0,
      fx: d.x,
      fy: d.y,
    }))
    const edges: GLink[] = links.map((l) => ({ source: l.source, target: l.target, weight: l.shared.length }))
    return { nodes, links: edges }
  }, [graphNodes, links])

  const relatedIds = useMemo(() => {
    const set = new Set<string>()
    for (const link of links) {
      if (link.source === currentId) set.add(link.target)
      if (link.target === currentId) set.add(link.source)
    }
    return set
  }, [links, currentId])

  useEffect(() => {
    const element = wrapperRef.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: Math.floor(entry.contentRect.width), height: Math.floor(entry.contentRect.height) })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const fit = useCallback(() => {
    const graph = graphRef.current
    if (!graph) return
    graph.zoomToFit(0, fitPadding)
    // 문서가 한두 개일 때 점이 너무 커지지 않게 합니다.
    if (!decorative && graph.zoom() > MAX_FIT_ZOOM) graph.zoom(MAX_FIT_ZOOM)
    fitZoom.current = graph.zoom()
    onZoomChange?.(100)
  }, [fitPadding, onZoomChange, decorative])

  const refitAfterResize = useRef(true)
  useEffect(() => {
    if (size.width === 0 || size.height === 0) return
    const graph = graphRef.current
    const wasFitted =
      !fitZoom.current || (graph ? Math.abs(graph.zoom() - fitZoom.current) < 0.01 : true)
    refitAfterResize.current = wasFitted
    if (!wasFitted) return
    const timer = window.setTimeout(fit, 30)
    return () => window.clearTimeout(timer)
  }, [size, fit, graphNodes])

  useEffect(() => {
    if (!zoomRequest) return
    const graph = graphRef.current
    if (!graph) return
    if (zoomRequest.type === 'fit') {
      fit()
      return
    }
    const next = graph.zoom() * (zoomRequest.type === 'in' ? 1.25 : 0.8)
    const clamped = Math.min(Math.max(next, fitZoom.current * 0.4), fitZoom.current * 5)
    graph.zoom(clamped, 200)
  }, [zoomRequest, fit])

  const focusNode = (id: string) => {
    setFocusId(id)
    // 고른 점이 화면 밖에 있으면 가운데로 옮깁니다.
    const graph = graphRef.current
    const node = graphNodes.find((n) => n.id === id)
    if (!graph || !node) return
    const { x, y } = graph.graph2ScreenCoords(node.x, node.y)
    if (x < 40 || y < 40 || x > size.width - 40 || y > size.height - 40) graph.centerAt(node.x, node.y, 200)
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return
    const from = focusId ?? currentId ?? graphNodes[0]?.id
    if (from === undefined) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onOpen?.(from)
      return
    }
    const next = nextNodeId(graphNodes, from, event.key)
    if (next === null) return
    event.preventDefault()
    focusNode(next)
  }

  const drawNode = useCallback(
    (node: GNode, ctx: CanvasRenderingContext2D, scale: number) => {
      const x = node.x ?? 0
      const y = node.y ?? 0
      const r = radiusOf(node.degree)
      const isCurrent = node.id === currentId
      const isRelated = relatedIds.has(node.id)
      const dimmed = matchedIds !== null && !matchedIds.has(node.id)

      let color = palette.node
      if (decorative) color = node.tone ? palette[node.tone] : palette.node
      else if (isCurrent) color = palette.rose
      else if (isRelated) color = palette.related

      ctx.globalAlpha = dimmed ? 0.2 : 1
      if (isCurrent && !decorative) {
        ctx.beginPath()
        ctx.arc(x, y, r + 5, 0, Math.PI * 2)
        ctx.fillStyle = palette.rose + '40'
        ctx.fill()
      }
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()

      const isFocused = focusId === node.id
      if (isFocused) {
        ctx.globalAlpha = 1
        ctx.beginPath()
        ctx.arc(x, y, r + 5 / scale, 0, Math.PI * 2)
        ctx.strokeStyle = palette.text
        ctx.lineWidth = 2 / scale
        ctx.stroke()
      }

      const showLabel =
        !decorative && (showAllLabels || isCurrent || isRelated || isFocused || hoverId === node.id)
      if (showLabel) {
        ctx.font = `${isCurrent ? 600 : 400} ${12 / scale}px ${FONT}`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'
        const label = shorten(node.title)
        const top = y + r + (isFocused ? 9 : 5) / scale
        // 선 위에서도 읽히도록 글자 둘레를 바탕색으로 두릅니다.
        ctx.strokeStyle = palette.bg
        ctx.lineWidth = 4 / scale
        ctx.lineJoin = 'round'
        ctx.strokeText(label, x, top)
        ctx.fillStyle = isCurrent || isFocused ? palette.text : palette.sub
        ctx.fillText(label, x, top)
      }
      ctx.globalAlpha = 1
    },
    [currentId, relatedIds, matchedIds, palette, decorative, showAllLabels, hoverId, focusId],
  )

  const paintPointerArea = useCallback((node: GNode, color: string, ctx: CanvasRenderingContext2D, scale: number) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(node.x ?? 0, node.y ?? 0, Math.max(radiusOf(node.degree) + 4, 10 / scale), 0, Math.PI * 2)
    ctx.fill()
  }, [])

  const linkColor = useCallback(
    (link: GLink) => {
      const a = endId(link.source)
      const b = endId(link.target)
      if (decorative) return palette.mauve + '66'
      if (matchedIds && !(matchedIds.has(a) && matchedIds.has(b))) return palette.mauve + '22'
      if (a === currentId || b === currentId) return palette.rose + 'e6'
      return palette.mauve + '88'
    },
    [palette, decorative, matchedIds, currentId],
  )

  const linkWidth = useCallback(
    (link: GLink) => {
      const touchesCurrent = endId(link.source) === currentId || endId(link.target) === currentId
      return (touchesCurrent ? 1.4 : 1) + (link.weight - 1) * 2.2
    },
    [currentId],
  )

  return (
    <div
      ref={wrapperRef}
      className="absolute inset-0 focus-visible:-outline-offset-2"
      style={{ pointerEvents: decorative ? 'none' : undefined, cursor: hoverId !== null ? 'pointer' : 'grab' }}
      {...(decorative
        ? { 'aria-hidden': true }
        : {
            role: 'listbox',
            tabIndex: 0,
            'aria-label': '문서 그래프. 화살표로 점을 고르고 Enter로 문서를 엽니다',
            'aria-activedescendant': focusId !== null ? `${optionId}-${focusId}` : undefined,
            onKeyDown: handleKeyDown,
            onFocus: (event) => {
              if (event.currentTarget.matches(':focus-visible')) setFocusId(currentId ?? graphNodes[0]?.id ?? null)
            },
            onBlur: () => setFocusId(null),
          })}
    >
      {!decorative &&
        graphNodes.map((node) => (
          <span
            key={node.id}
            id={`${optionId}-${node.id}`}
            role="option"
            aria-selected={node.id === currentId}
            className="sr-only"
          >
            {node.title}
          </span>
        ))}
      {size.width > 0 && (
        <ForceGraph2D<GNode, GLink>
          ref={graphRef}
          width={size.width}
          height={size.height}
          graphData={data}
          backgroundColor="rgba(0,0,0,0)"
          cooldownTicks={0}
          warmupTicks={0}
          enableNodeDrag={false}
          enableZoomInteraction={!decorative}
          enablePanInteraction={!decorative}
          minZoom={0.02}
          maxZoom={8}
          nodeRelSize={1}
          nodeCanvasObjectMode={() => 'replace'}
          nodeCanvasObject={drawNode}
          nodePointerAreaPaint={paintPointerArea}
          nodeLabel={() => ''}
          linkColor={linkColor}
          linkWidth={linkWidth}
          onNodeHover={(node) => setHoverId(node ? node.id : null)}
          onNodeClick={(node) => onOpen?.(node.id)}
          onZoom={({ k }) => {
            if (fitZoom.current) onZoomChange?.(Math.round((k / fitZoom.current) * 100))
          }}
        />
      )}
    </div>
  )
}
