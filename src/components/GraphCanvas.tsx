import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ForceGraph2D, { type ForceGraphMethods } from 'react-force-graph-2d'
import type { Doc, DocLink } from '@/lib/documents'
import type { Theme } from '@/lib/theme'

interface GNode {
  id: number
  title: string
  degree: number
  fx: number
  fy: number
  x?: number
  y?: number
}

interface GLink {
  source: number | GNode
  target: number | GNode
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
const radiusOf = (degree: number) => 5 + degree * 1.8
const endId = (end: number | GNode) => (typeof end === 'object' ? end.id : end)

interface Props {
  docs: Doc[]
  links: DocLink[]
  theme: Theme
  currentId?: number
  matchedIds?: Set<number> | null
  showAllLabels?: boolean
  onSelect?: (id: number) => void
  /** 시작 화면 장식용: 움직이거나 눌러지지 않고, 이름표도 없습니다. */
  decorative?: boolean
  fitPadding?: number
  zoomRequest?: { type: 'in' | 'out'; nonce: number } | null
  onZoomChange?: (percent: number) => void
}

export function GraphCanvas({
  docs,
  links,
  theme,
  currentId,
  matchedIds = null,
  showAllLabels = false,
  onSelect,
  decorative = false,
  fitPadding = 80,
  zoomRequest = null,
  onZoomChange,
}: Props) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const graphRef = useRef<ForceGraphMethods<GNode, GLink> | undefined>(undefined)
  const fitZoom = useRef(0)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [hoverId, setHoverId] = useState<number | null>(null)

  // eslint-disable-next-line react-hooks/exhaustive-deps -- 테마가 바뀔 때 CSS 변수를 다시 읽습니다.
  const palette = useMemo(readPalette, [theme])

  const data = useMemo(() => {
    const degree = new Map<number, number>()
    for (const link of links) {
      degree.set(link.source, (degree.get(link.source) ?? 0) + 1)
      degree.set(link.target, (degree.get(link.target) ?? 0) + 1)
    }
    const nodes: GNode[] = docs.map((d) => ({
      id: d.id,
      title: d.title,
      degree: degree.get(d.id) ?? 0,
      fx: d.x,
      fy: d.y,
    }))
    const edges: GLink[] = links.map((l) => ({ source: l.source, target: l.target, weight: l.shared.length }))
    return { nodes, links: edges }
  }, [docs, links])

  const relatedIds = useMemo(() => {
    const set = new Set<number>()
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
    fitZoom.current = graph.zoom()
    onZoomChange?.(100)
  }, [fitPadding, onZoomChange])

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
  }, [size, fit, docs.length])

  useEffect(() => {
    if (!zoomRequest) return
    const graph = graphRef.current
    if (!graph) return
    const next = graph.zoom() * (zoomRequest.type === 'in' ? 1.25 : 0.8)
    const clamped = Math.min(Math.max(next, fitZoom.current * 0.4), fitZoom.current * 5)
    graph.zoom(clamped, 200)
  }, [zoomRequest])

  const decorColor = useCallback(
    (id: number) => {
      const map: Record<number, string> = {
        12: palette.rose,
        1: palette.pink,
        6: palette.pink,
        11: palette.peach,
        10: palette.sage,
      }
      return map[id] ?? palette.node
    },
    [palette],
  )

  const drawNode = useCallback(
    (node: GNode, ctx: CanvasRenderingContext2D, scale: number) => {
      const x = node.x ?? 0
      const y = node.y ?? 0
      const r = radiusOf(node.degree)
      const isCurrent = node.id === currentId
      const isRelated = relatedIds.has(node.id)
      const dimmed = matchedIds !== null && !matchedIds.has(node.id)

      let color = palette.node
      if (decorative) color = decorColor(node.id)
      else if (isCurrent) color = palette.rose
      else if (isRelated) color = palette.pink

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

      const showLabel = !decorative && (showAllLabels || isCurrent || isRelated || hoverId === node.id)
      if (showLabel) {
        ctx.font = `${isCurrent ? 600 : 400} ${12 / scale}px ${FONT}`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'
        ctx.fillStyle = isCurrent ? palette.text : palette.sub
        ctx.fillText(node.title, x, y + r + 5 / scale)
      }
      ctx.globalAlpha = 1
    },
    [currentId, relatedIds, matchedIds, palette, decorative, decorColor, showAllLabels, hoverId],
  )

  const paintPointerArea = useCallback((node: GNode, color: string, ctx: CanvasRenderingContext2D) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(node.x ?? 0, node.y ?? 0, radiusOf(node.degree) + 4, 0, Math.PI * 2)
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
      className="absolute inset-0"
      style={{ pointerEvents: decorative ? 'none' : undefined, cursor: hoverId !== null ? 'pointer' : 'grab' }}
      aria-hidden={decorative}
    >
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
          minZoom={0.2}
          maxZoom={8}
          nodeRelSize={1}
          nodeCanvasObjectMode={() => 'replace'}
          nodeCanvasObject={drawNode}
          nodePointerAreaPaint={paintPointerArea}
          nodeLabel={() => ''}
          linkColor={linkColor}
          linkWidth={linkWidth}
          onNodeHover={(node) => setHoverId(node ? node.id : null)}
          onNodeClick={(node) => onSelect?.(node.id)}
          onZoom={({ k }) => {
            if (fitZoom.current) onZoomChange?.(Math.round((k / fitZoom.current) * 100))
          }}
        />
      )}
    </div>
  )
}
