import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
} from 'react'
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
  tie: string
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
    tie: read('--tie'),
  }
}

const FONT = "'IBM Plex Sans KR', system-ui, sans-serif"
const MAX_FIT_ZOOM = 1.6
const MAX_LABEL = 24
/** 이보다 많은 이름을 적을 때만 겹치는 이름을 뺍니다. */
const MAX_FREE_LABELS = 12
const shorten = (title: string) => (title.length > MAX_LABEL ? `${title.slice(0, MAX_LABEL)}…` : title)
/** 점의 반지름과 선의 굵기 (디자인 명세서 8장) */
const radiusOf = (degree: number) => (13 + Math.min(degree, 7) * 2.2) / 2
const widthOf = (shared: number) => 1.2 + (shared - 1) * 2.4
const FADE_MS = 180
/** 0~1의 투명도를 색 뒤에 붙일 두 자리로 바꿉니다. */
const alpha = (value: number) =>
  Math.round(Math.min(1, Math.max(0, value)) * 255)
    .toString(16)
    .padStart(2, '0')
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const endId = (end: string | GNode) => (typeof end === 'object' ? end.id : end)

/** 무엇을 중심으로 보여 주는지. peeking이면 마우스나 키보드로 고른 문서입니다. */
interface Focus {
  id?: string
  peeking: boolean
}

export interface GraphCanvasHandle {
  /** 점의 화면 자리와 반지름 */
  locate: (id: string) => { x: number; y: number; radius: number } | null
  /** 그래프에 초점을 두고 그 점을 고릅니다. */
  focus: (id: string) => void
}

export interface ZoomRequest {
  type: 'in' | 'out' | 'fit'
  nonce: number
}

interface Props {
  ref?: Ref<GraphCanvasHandle>
  nodes: GraphNode[]
  links: DocLink[]
  theme: Theme
  currentId?: string
  matchedIds?: Set<string> | null
  showAllLabels?: boolean
  /** 점을 누르거나 키보드로 골라 Enter를 눌렀을 때 */
  onOpen?: (id: string) => void
  /** 마우스를 올렸거나 키보드로 고른 문서. 이 문서의 연결을 먼저 보여 줍니다. (GR-02) */
  peekId?: string | null
  onPeek?: (id: string | null) => void
  /** 카드가 떠 있어 이름을 적지 않을 점 */
  poppedId?: string | null
  onMove?: () => void
  /** 시작 화면 장식용: 움직이거나 눌러지지 않고, 이름표도 없습니다. */
  decorative?: boolean
  fitPadding?: number
  zoomRequest?: ZoomRequest | null
  onZoomChange?: (percent: number) => void
}

export function GraphCanvas({
  ref,
  nodes: graphNodes,
  links,
  theme,
  currentId,
  matchedIds = null,
  showAllLabels = false,
  onOpen,
  peekId = null,
  onPeek,
  poppedId = null,
  onMove,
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

  // 고른 문서가 바뀌면 0.18초 동안 앞 모습에서 넘어갑니다.
  // 얼마나 넘어갔는지(k)는 그릴 때만 읽으므로 화면을 다시 계산하지 않습니다.
  const [focus, setFocus] = useState<{ from: Focus; to: Focus; fade: { k: number } }>(() => {
    const to = { id: peekId ?? currentId, peeking: peekId !== null }
    return { from: to, to, fade: { k: 1 } }
  })
  if (focus.to.id !== (peekId ?? currentId) || focus.to.peeking !== (peekId !== null)) {
    setFocus({ from: focus.to, to: { id: peekId ?? currentId, peeking: peekId !== null }, fade: { k: 0 } })
  }
  const { to, fade } = focus
  const [faded, setFaded] = useState(fade)
  useEffect(() => {
    if (decorative || fade.k === 1) return
    const start = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? -FADE_MS : performance.now()
    let frame = requestAnimationFrame(function step(now) {
      fade.k = Math.min(1, Math.max(0, (now - start) / FADE_MS))
      // 마지막 모습까지 그린 다음 장면에 멈춥니다.
      frame = requestAnimationFrame(fade.k < 1 ? step : () => setFaded(fade))
    })
    return () => cancelAnimationFrame(frame)
  }, [fade, decorative])

  const neighbors = useMemo(() => {
    const map = new Map<string, Set<string>>()
    const add = (a: string, b: string) => map.set(a, (map.get(a) ?? new Set()).add(b))
    for (const link of links) {
      add(link.source, link.target)
      add(link.target, link.source)
    }
    return map
  }, [links])
  const relatedIds = useMemo(() => neighbors.get(to.id ?? '') ?? new Set<string>(), [neighbors, to])

  const nodeAlpha = useCallback(
    (id: string, { id: center, peeking }: Focus) => {
      if (peeking) return id === center || neighbors.get(center!)?.has(id) ? 1 : 0.3
      return matchedIds && !matchedIds.has(id) ? 0.28 : 1
    },
    [matchedIds, neighbors],
  )
  const linkLook = useCallback(
    (a: string, b: string, { id: center, peeking }: Focus) => {
      const mine = a === center || b === center
      if (matchedIds && !peeking) return { alpha: matchedIds.has(a) && matchedIds.has(b) ? 0.9 : 0.1, mine: false }
      return { alpha: mine ? 0.95 : peeking ? 0.14 : 0.5, mine }
    },
    [matchedIds],
  )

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

  useImperativeHandle(
    ref,
    () => ({
      locate(id) {
        const graph = graphRef.current
        const node = data.nodes.find((n) => n.id === id)
        if (!graph || !node) return null
        return { ...graph.graph2ScreenCoords(node.fx, node.fy), radius: radiusOf(node.degree) * graph.zoom() }
      },
      focus(id) {
        wrapperRef.current?.focus({ preventScroll: true })
        setFocusId(id)
      },
    }),
    [data],
  )

  const focusNode = (id: string) => {
    setFocusId(id)
    onPeek?.(id)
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
      const isCurrent = node.id === to.id
      const isRelated = relatedIds.has(node.id)
      const opacity = decorative ? 1 : mix(nodeAlpha(node.id, focus.from), nodeAlpha(node.id, to), fade.k)
      const searching = matchedIds !== null && !to.peeking

      let color = palette.node
      if (decorative) color = node.tone ? palette[node.tone] : palette.node
      else if (searching) color = matchedIds.has(node.id) ? palette.rose : palette.node
      else if (isCurrent) color = palette.rose
      else if (isRelated) color = palette.related

      ctx.globalAlpha = opacity
      if (isCurrent && !decorative && !searching) {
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

      ctx.globalAlpha = 1
    },
    [focus, fade, to, nodeAlpha, relatedIds, matchedIds, palette, decorative, focusId],
  )

  /** 이름은 점을 모두 그린 뒤에 적습니다. 많으면 고른 문서와 연결이 많은 문서부터 적고, 겹치는 이름은 뺍니다. */
  const drawLabels = useCallback(
    (ctx: CanvasRenderingContext2D, scale: number) => {
      if (decorative) return
      const searching = matchedIds !== null && !to.peeking
      const rank = (n: GNode) => (n.id === focusId ? 2 : n.id === to.id ? 1 : 0)
      const named = data.nodes
        .filter(
          ({ id }) =>
            id !== poppedId &&
            (showAllLabels || id === focusId || (searching ? matchedIds.has(id) : id === to.id || relatedIds.has(id))),
        )
        .sort((a, b) => rank(b) - rank(a) || b.degree - a.degree)
      const crowded = named.length > MAX_FREE_LABELS && !showAllLabels
      const taken: { left: number; right: number; top: number }[] = []
      const height = 15 / scale
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      ctx.lineJoin = 'round'
      for (const node of named) {
        const isCurrent = node.id === to.id
        const isFocused = node.id === focusId
        const label = shorten(node.title)
        const top = node.fy + radiusOf(node.degree) + (isFocused ? 9 : 5) / scale
        ctx.font = `${isCurrent ? 600 : 400} ${12 / scale}px ${FONT}`
        if (crowded) {
          const half = ctx.measureText(label).width / 2 + 3 / scale
          const box = { left: node.fx - half, right: node.fx + half, top }
          if (taken.some((t) => box.left < t.right && box.right > t.left && Math.abs(box.top - t.top) < height)) continue
          taken.push(box)
        }
        ctx.globalAlpha = mix(nodeAlpha(node.id, focus.from), nodeAlpha(node.id, to), fade.k)
        // 선 위에서도 읽히도록 글자 둘레를 바탕색으로 두릅니다.
        ctx.strokeStyle = palette.bg
        ctx.lineWidth = 4 / scale
        ctx.strokeText(label, node.fx, top)
        ctx.fillStyle = isCurrent || isFocused ? palette.text : palette.sub
        ctx.fillText(label, node.fx, top)
      }
      ctx.globalAlpha = 1
    },
    [data, focus, fade, to, nodeAlpha, relatedIds, matchedIds, palette, decorative, showAllLabels, poppedId, focusId],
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
      const next = linkLook(a, b, to)
      return (next.mine ? palette.tie : palette.mauve) + alpha(mix(linkLook(a, b, focus.from).alpha, next.alpha, fade.k))
    },
    [palette, decorative, linkLook, focus, fade, to],
  )


  /** 라이브러리처럼 같은 색의 선을 한 번에 묶어 그리면 선이 많을 때 초당 40장면까지 느려져, 하나씩 그립니다. */
  const drawLink = useCallback(
    (link: GLink, ctx: CanvasRenderingContext2D, scale: number) => {
      const { source, target } = link
      if (typeof source !== 'object' || typeof target !== 'object') return
      ctx.beginPath()
      ctx.moveTo(source.fx, source.fy)
      ctx.lineTo(target.fx, target.fy)
      ctx.strokeStyle = linkColor(link)
      ctx.lineWidth = widthOf(link.weight) / scale
      ctx.stroke()
    },
    [linkColor],
  )

  return (
    <div
      ref={wrapperRef}
      className="absolute inset-0 focus-visible:-outline-offset-2"
      style={{ pointerEvents: decorative ? 'none' : undefined, cursor: peekId !== null ? 'pointer' : 'grab' }}
      {...(decorative
        ? { 'aria-hidden': true }
        : {
            role: 'listbox',
            tabIndex: 0,
            'aria-label': '문서 그래프. 화살표로 점을 고르고 Enter로 문서를 엽니다',
            'aria-activedescendant': focusId !== null ? `${optionId}-${focusId}` : undefined,
            onKeyDown: handleKeyDown,
            onFocus: (event) => {
              const first = currentId ?? graphNodes[0]?.id
              if (!event.currentTarget.matches(':focus-visible') || first === undefined) return
              setFocusId(first)
              onPeek?.(first)
            },
            onBlur: () => {
              setFocusId(null)
              onPeek?.(null)
            },
            onPointerLeave: () => onPeek?.(null),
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
          autoPauseRedraw={decorative || faded === fade}
          enableNodeDrag={false}
          enableZoomInteraction={!decorative}
          enablePanInteraction={!decorative}
          minZoom={0.02}
          maxZoom={8}
          nodeRelSize={1}
          nodeCanvasObjectMode={() => 'replace'}
          nodeCanvasObject={drawNode}
          onRenderFramePost={drawLabels}
          nodePointerAreaPaint={paintPointerArea}
          nodeLabel={() => ''}
          linkCanvasObject={drawLink}
          onNodeHover={(node) => onPeek?.(node ? node.id : null)}
          onNodeClick={(node) => onOpen?.(node.id)}
          onZoom={({ k }) => {
            onMove?.()
            if (fitZoom.current) onZoomChange?.(Math.round((k / fitZoom.current) * 100))
          }}
        />
      )}
    </div>
  )
}
