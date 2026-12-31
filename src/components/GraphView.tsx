import {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type Ref,
} from 'react'
import { Maximize, Minus, Plus } from 'lucide-react'
import { blockColor, CardFace, frameStyle, type CardLook } from '@/components/Card'
import type { Origin } from '@/components/DocumentSheet'
import { Button } from '@/components/ui/button'
import { docNode, goBack, moveTo, startAt, unfold, type Explore, type GraphIndex, type Line } from '@/lib/graph/explore'
import { hull, type Scene, type SceneLayout, type SceneNode } from '@/lib/graph/layout'
import { bundleName, placeNames, type Name } from '@/lib/graph/names'
import { nextNodeId } from '@/lib/graph/navigate'
import { placePeek, type Peek } from '@/lib/graph/peek'
import type { Point } from '@/lib/graph/types'
import { CARD } from '@/lib/packs/card'
import { clamp, isCalm } from '@/lib/packs/motion'
import { PACK_COLORS } from '@/lib/packs/palette'
import type { PackModel } from '@/lib/packs/rules'
import { cn } from '@/lib/utils'

/*
 * 한 팩이나 한 문서에서 시작해 조금씩 펼치는 그래프입니다. 점은 60개, 선은 150개까지만 그립니다. (GR-01~05)
 */

/** 점 위를 지나가기만 할 때 카드가 번쩍이지 않게 기다리는 시간 */
const PEEK_WAIT = 130
const MOVE_MS = 520
const MAX_ZOOM = 1.7
/** 끌었다고 볼 거리 */
const DRAG = 4

export interface GraphViewHandle {
  /** 떠 있는 카드의 자리. 없으면 점의 자리입니다. */
  originOf: (docId: string) => Origin | null
  /** 문서를 닫을 때 돌아갈 점의 자리 */
  nodeOf: (docId: string) => Origin | null
  focus: (docId: string) => void
}

interface Props {
  ref: Ref<GraphViewHandle>
  index: GraphIndex
  now: Explore
  onChange: (next: Explore) => void
  layout: SceneLayout
  model: PackModel
  matched: ReadonlySet<string> | null
  onOpen: (id: string) => void
  looks: ReadonlyMap<string, CardLook>
  /** 마우스를 올렸거나 키보드로 고른 문서 */
  peekId: string | null
  onPeek: (id: string | null) => void
  docOpen: boolean
}

/** 화면의 왼쪽 위에 오는 자리와 배율입니다. */
interface View extends Point {
  k: number
}

const curve = (a: Point, b: Point, side: number) => {
  const dx = b.x - a.x
  const dy = b.y - a.y
  return `M${a.x} ${a.y}Q${(a.x + b.x) / 2 - dy * 0.13 * side} ${(a.y + b.y) / 2 + dx * 0.13 * side} ${b.x} ${b.y}`
}
const outline = (points: Point[]) =>
  `M${hull(points).map(({ x, y }) => `${x} ${y}`).join('L')}${points.length === 1 ? 'l.01 0' : ''}Z`
const mix = (a: number, b: number, k: number) => a + (b - a) * k

/** 오른쪽 아래에 뜨는 가운데 문서 안내의 자리 */
const CARD_AREA = { width: 300, height: 240 }

/** 모든 점이 보이게 맞춥니다. 문서 안내가 점을 가리면 그만큼 왼쪽에 모읍니다. */
function fitView(nodes: SceneNode[], width: number, height: number, hasCard: boolean): View {
  const full = fitTo(nodes, width, height)
  const covered = nodes.some(
    ({ x, y, radius }) =>
      (x + radius - full.x) * full.k > width - CARD_AREA.width && (y + radius - full.y) * full.k > height - CARD_AREA.height,
  )
  return hasCard && covered ? fitTo(nodes, width - CARD_AREA.width, height) : full
}

function fitTo(nodes: SceneNode[], width: number, height: number): View {
  const xs = nodes.map((n) => n.x)
  const ys = nodes.map((n) => n.y)
  const [left, right] = [Math.min(...xs) - 90, Math.max(...xs) + 90]
  const [top, bottom] = [Math.min(...ys) - 60, Math.max(...ys) + 60]
  const k = Math.min(MAX_ZOOM, width / (right - left), (height - 110) / (bottom - top))
  return { k, x: (left + right) / 2 - width / 2 / k, y: (top + bottom) / 2 - (height / 2 + 8) / k }
}

export function GraphView({ ref, index, now, onChange, layout, model, matched, onOpen, looks, peekId, onPeek, docOpen }: Props) {
  const wrapper = useRef<HTMLDivElement>(null)
  const world = useRef<SVGGElement>(null)
  const nodeRefs = useRef(new Map<string, SVGGElement>())
  const lineRefs = useRef<SVGGElement>(null)
  const areaRefs = useRef<SVGGElement>(null)
  const view = useRef<View | null>(null)
  const fitted = useRef(1)
  /** 직접 옮기거나 키웠는지. 그러면 크기가 바뀌어도 저절로 맞추지 않습니다. */
  const touched = useRef(false)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  /** 움직임이 끝난 뒤의 모습. 이름은 이때만 적습니다. */
  const [still, setStill] = useState<{ scene: Scene; k: number; moves: number } | null>(null)
  const [hotBundle, setHotBundle] = useState<string | null>(null)
  const [allNames, setAllNames] = useState(false)
  const [stop, setStop] = useState<string | null>(null)
  const [popped, setPopped] = useState<{ id: string; at: Peek } | null>(null)

  const scene = useMemo(() => layout.arrange(index, now), [layout, index, now])
  const byKey = useMemo(() => new Map(scene.nodes.map((n) => [n.key, n])), [scene])
  const neighbors = useMemo(() => {
    const map = new Map(scene.nodes.map((n) => [n.key, new Set([n.key])]))
    for (const { a, b } of scene.lines) {
      map.get(a)?.add(b)
      map.get(b)?.add(a)
    }
    return map
  }, [scene])

  const paintView = useCallback((next: View) => {
    view.current = next
    world.current?.setAttribute('transform', `scale(${next.k}) translate(${-next.x} ${-next.y})`)
  }, [])
  const settle = useCallback((to: Scene) => setStill((s) => ({ scene: to, k: view.current!.k, moves: (s?.moves ?? 0) + 1 })), [])

  useLayoutEffect(() => {
    const element = wrapper.current!
    const read = () => setSize({ width: element.clientWidth, height: element.clientHeight })
    read()
    const observer = new ResizeObserver(read)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // 점은 펼친 문서에서 나와 제자리로 가고, 화면은 전체가 보이게 맞춰집니다.
  const drawn = useRef<Scene | null>(null)
  useLayoutEffect(() => {
    if (!size || size.width === 0) return
    const same = drawn.current === scene
    if (same && touched.current) return
    const first = drawn.current === null
    drawn.current = scene
    touched.current = false
    const to = fitView(scene.nodes, size.width, size.height, now.center !== null)
    const from = view.current ?? to
    fitted.current = to.k
    const quick = same || isCalm()
    const place = (e: number) => {
      const at = new Map(
        scene.nodes.map((n) => [n.key, { x: mix(n.from.x, n.x, e), y: mix(n.from.y, n.y, e) }]),
      )
      for (const node of scene.nodes) {
        const element = nodeRefs.current.get(node.key)
        const { x, y } = at.get(node.key)!
        element?.setAttribute('transform', `translate(${x} ${y})`)
        element?.style.setProperty('--enter', node.isNew ? String(e) : '1')
      }
      scene.lines.forEach((line, i) =>
        lineRefs.current?.children[i]?.setAttribute('d', curve(at.get(line.a)!, at.get(line.b)!, line.a < line.b ? 1 : -1)),
      )
      scene.areas.forEach((area, i) =>
        areaRefs.current?.children[i]?.setAttribute('d', outline(area.nodes.map((n) => at.get(n.key)!))),
      )
      paintView({ x: mix(from.x, to.x, e), y: mix(from.y, to.y, e), k: mix(from.k, to.k, e) })
    }
    if (quick) {
      place(1)
      settle(scene)
      return
    }
    const start = performance.now()
    let frame = 0
    const tick = (time: number) => {
      const q = clamp((time - start) / (first ? MOVE_MS * 0.8 : MOVE_MS), 0, 1)
      place(1 - (1 - q) ** 3)
      if (q < 1) frame = requestAnimationFrame(tick)
      else settle(scene)
    }
    place(0)
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      // 멈춘 자리에서 다시 시작할 수 있게 합니다.
      if (drawn.current === scene) drawn.current = null
    }
  }, [scene, size, now.center, paintView, settle])

  /** 화면의 (x, y)를 그대로 두고 배율을 바꿉니다. */
  const zoomAt = useCallback(
    (by: number, x: number, y: number) => {
      const from = view.current
      if (!from) return
      const k = clamp(from.k * by, fitted.current * 0.5, Math.max(3, fitted.current * 4))
      touched.current = true
      paintView({ k, x: from.x + x / from.k - x / k, y: from.y + y / from.k - y / k })
      setStill((s) => s && { ...s, k, moves: s.moves + 1 })
    },
    [paintView],
  )
  useEffect(() => {
    const element = wrapper.current!
    const onWheel = (event: WheelEvent) => {
      if ((event.target as Element).closest('[data-chrome]')) return
      event.preventDefault()
      const box = element.getBoundingClientRect()
      zoomAt(Math.exp(-clamp(event.deltaY, -120, 120) * 0.002), event.clientX - box.x, event.clientY - box.y)
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [zoomAt])
  const fit = () => {
    if (!size) return
    touched.current = false
    const to = fitView(scene.nodes, size.width, size.height, now.center !== null)
    fitted.current = to.k
    paintView(to)
    settle(scene)
  }

  const drag = useRef<{ x: number; y: number; from: View; moved: boolean } | null>(null)
  const wasDragged = useRef(false)
  const onPointerDown = (event: PointerEvent) => {
    wasDragged.current = false
    if (event.button !== 0 || !view.current) return
    drag.current = { x: event.clientX, y: event.clientY, from: view.current, moved: false }
  }
  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const now = drag.current
    if (!now) return
    const dx = event.clientX - now.x
    const dy = event.clientY - now.y
    if (!now.moved && Math.hypot(dx, dy) < DRAG) return
    if (!now.moved) {
      now.moved = true
      wasDragged.current = true
      touched.current = true
      event.currentTarget.setPointerCapture(event.pointerId)
      onPeek(null)
    }
    paintView({ k: now.from.k, x: now.from.x - dx / now.from.k, y: now.from.y - dy / now.from.k })
  }
  const onPointerUp = () => {
    if (drag.current?.moved) setStill((s) => s && { ...s, moves: s.moves + 1 })
    drag.current = null
  }

  const locate = useCallback(
    (docId: string) => {
      const node = byKey.get(docNode(docId))
      const v = view.current
      return node && v ? { x: (node.x - v.x) * v.k, y: (node.y - v.y) * v.k, radius: node.radius * v.k } : null
    },
    [byKey],
  )
  const showing = popped !== null && popped.id === peekId && !docOpen && byKey.has(docNode(popped.id)) ? popped : null
  const ready = still?.scene === scene

  // 0.13초 머무르면 그 문서의 카드가 옆에 뜹니다. 화면을 옮기면 자리를 다시 잡습니다.
  useEffect(() => {
    if (peekId === null || docOpen || !ready) return
    const timer = setTimeout(() => {
      const at = locate(peekId)
      const element = wrapper.current
      if (!at || !element) return
      const others = scene.nodes.flatMap(({ docId }) => {
        const place = docId === null || docId === peekId ? null : locate(docId)
        return place ? [{ x: place.x, y: place.y, related: index.shared(peekId, docId!) > 0 }] : []
      })
      setPopped({ id: peekId, at: placePeek(at, others, { width: element.clientWidth, height: element.clientHeight }, at.radius) })
    }, PEEK_WAIT)
    return () => clearTimeout(timer)
  }, [peekId, docOpen, ready, still?.moves, scene, locate, index])

  useImperativeHandle(ref, () => {
    const nodeOf = (docId: string) => {
      const at = locate(docId)
      return at ? { x: at.x, y: at.y, s: 0.1 } : null
    }
    return {
      nodeOf,
      originOf(docId) {
        if (showing?.id !== docId) return nodeOf(docId)
        const { x, y, s } = showing.at
        return { x: x + (CARD.width * s) / 2, y: y + (CARD.height * s) / 2, s }
      },
      focus: (docId) => nodeRefs.current.get(docNode(docId))?.focus({ preventScroll: true }),
    }
  }, [showing, locate])

  const hot = hotBundle !== null && byKey.has(hotBundle) ? hotBundle : peekId !== null && byKey.has(docNode(peekId)) ? docNode(peekId) : null
  const center = now.center === null ? null : docNode(now.center)
  const zoom = ready ? still.k : null
  const titles = useMemo(
    () => (zoom === null ? null : placeNames({ scene, index, k: zoom, hot, center, neighbors, all: allNames, matched })),
    [zoom, scene, index, hot, center, neighbors, allNames, matched],
  )
  const lit = hot === null ? null : neighbors.get(hot)!
  const enter = ({ key, docId }: SceneNode) => {
    setHotBundle(docId === null ? key : null)
    onPeek(docId)
  }
  const leave = () => {
    setHotBundle(null)
    onPeek(null)
  }

  const press = (node: SceneNode) => {
    if (wasDragged.current) return
    leave()
    if (node.docId === null) onChange(unfold(index, now, node.folded))
    else if (node.docId === now.center) onOpen(node.docId)
    else onChange(moveTo(index, now, node.docId))
  }

  // Tab으로는 그래프에 한 번만 들어오고, 그 안에서는 화살표로 옮깁니다.
  const tabStop = stop !== null && byKey.has(stop) ? stop : (center ?? scene.nodes[0]?.key)
  // 누른 버튼이나 점이 사라지면 초점을 그래프로 옮겨 키보드로 이어 갈 수 있게 합니다.
  useEffect(() => {
    if (!docOpen && tabStop && document.activeElement === document.body) nodeRefs.current.get(tabStop)?.focus({ preventScroll: true })
    // 보는 장면이 바뀔 때만 살핍니다.
  }, [scene])
  const onKeyDown = (event: KeyboardEvent, node: SceneNode) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      wasDragged.current = false
      setStop(node.key)
      press(node)
      return
    }
    const next = nextNodeId(scene.nodes.map(({ key, x, y }) => ({ id: key, x, y })), node.key, event.key)
    if (next === null) return
    event.preventDefault()
    setStop(next)
    nodeRefs.current.get(next)?.focus({ preventScroll: true })
  }

  const colorOf = (tag: string | null) => (tag ? (model.groupOf.get(tag)?.color ?? null) : null)
  const alphaOf = (node: SceneNode) => {
    if (lit) return lit.has(node.key) ? 1 : 0.25
    return matched && (node.docId === null || !matched.has(node.docId)) ? 0.25 : 1
  }
  const fromTitle = 'doc' in now.from ? index.docs.get(now.from.doc)!.title : `${now.from.tag} 팩`
  const centerDoc = now.center === null ? null : index.docs.get(now.center)!
  const card = showing && looks.get(showing.id)
  const stepButton = 'size-8 rounded-md border-transparent bg-transparent text-sub hover:bg-hover hover:text-text'
  const panel = 'rounded-lg border border-line bg-raise'
  const text = 'h-8 flex-none rounded-md border border-line bg-raise px-3 font-medium hover:bg-hover'

  return (
    <main ref={wrapper} aria-label="그래프" className="absolute inset-0 overflow-hidden bg-bg select-none">
      <div data-world className="absolute inset-0">
        <svg
          role="group"
          aria-label="이어진 문서 그래프. 화살표로 점을 고르고 Enter로 펼칩니다"
          className="size-full cursor-grab touch-none active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <g ref={world}>
            <g ref={areaRefs}>
              {scene.areas.map(({ tag }) => {
                const color = colorOf(tag)
                const bed = color === null ? 'var(--side)' : `light-dark(${PACK_COLORS[color].light.bed}, ${PACK_COLORS[color].dark.bed})`
                return <path key={tag} fill={bed} stroke={bed} strokeWidth="62" strokeLinejoin="round" strokeLinecap="round" />
              })}
            </g>
            <g ref={lineRefs} fill="none" strokeLinecap="round">
              {scene.lines.map((line) => (
                <LinePath key={`${line.a} ${line.b}`} line={line} hot={hot} dim={matched !== null} />
              ))}
            </g>
            {scene.nodes.map((node) => {
              const { key, docId, folded, radius, tag } = node
              const color = colorOf(tag)
              const tint = color === null ? 'var(--node)' : `color-mix(in srgb, ${blockColor(color)} ${docId === null ? 40 : 48}%, var(--node))`
              const isCenter = key === center
              const found = matched !== null && docId !== null && matched.has(docId)
              const doc = docId === null ? null : index.docs.get(docId)!
              return (
                <g
                  key={key}
                  ref={(element) => {
                    if (element) nodeRefs.current.set(key, element)
                    else nodeRefs.current.delete(key)
                  }}
                  role="button"
                  tabIndex={key === tabStop ? 0 : -1}
                  data-node={key}
                  aria-label={
                    doc
                      ? `${doc.title}, 이어진 문서 ${index.degree(doc.id)}개${isCenter ? ', 누르면 문서가 열립니다' : ''}`
                      : `${bundleName(tag)} ${folded.length}개 더 펼치기`
                  }
                  className="graph-node cursor-pointer outline-none"
                  style={{ opacity: `calc(var(--enter, 1) * ${alphaOf(node)})` }}
                  onPointerEnter={() => !drag.current?.moved && enter(node)}
                  onPointerLeave={leave}
                  onFocus={(event) => event.currentTarget.matches(':focus-visible') && enter(node)}
                  onBlur={leave}
                  onClick={() => press(node)}
                  onKeyDown={(event) => onKeyDown(event, node)}
                >
                  <circle r={radius + 8} fill="transparent" />
                  {isCenter && <circle r={radius + 6} fill="var(--rose)" opacity=".3" />}
                  <circle
                    className="graph-dot"
                    r={radius}
                    fill={docId === null ? 'var(--raise)' : isCenter || found ? 'var(--rose)' : tint}
                    {...(docId === null && { stroke: tint, strokeWidth: 1.6, strokeDasharray: '3 3' })}
                  />
                  {docId === null && (
                    <text textAnchor="middle" dy=".35em" fontSize="12" fontWeight="600" fill="var(--text)">
                      +{folded.length}
                    </text>
                  )}
                </g>
              )
            })}
            {titles && (
              <Names names={titles.names} />
            )}
          </g>
        </svg>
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
            className="relative h-[400px] w-[232px] animate-[card-pop_.26s_cubic-bezier(.32,.72,0,1)] overflow-hidden rounded-[8px] text-text shadow-[var(--card-shadow)]"
            style={{ ...frameStyle(card.tier), transformOrigin: showing.at.from }}
          >
            <CardFace {...card} />
          </div>
        </div>
      )}

      <div data-chrome className="absolute top-3 left-5 flex max-w-[calc(100%-2.5rem)] items-center gap-2 text-[13px] text-sub">
        <span className="flex-none">시작한 곳</span>
        <b className="truncate text-[15px] text-text">{fromTitle}</b>
        {now.trail.length > 0 && (
          <>
            <button type="button" className={cn(text, 'ml-1')} onClick={() => onChange(goBack(now))}>
              한 단계 뒤로
            </button>
            <button type="button" className={text} onClick={() => onChange(startAt(index, now.from))}>
              처음으로
            </button>
          </>
        )}
      </div>

      <div data-chrome className="pointer-events-none absolute bottom-5 left-5 flex flex-col gap-1.5 text-xs text-sub">
        <span>
          점 {scene.nodes.length}개 · 선 {scene.lines.length}개를 보고 있습니다
        </span>
        {allNames && titles && titles.placed < titles.wanted && (
          <span>
            제목은 {titles.wanted}개 중 {titles.placed}개를 적었습니다. 확대하면 더 보입니다
          </span>
        )}
        <span className="flex items-center gap-3">
          <svg width="34" height="10" viewBox="0 0 34 10" aria-hidden className="text-mauve">
            <line x1="0" y1="2" x2="34" y2="2" stroke="currentColor" strokeWidth="1" />
            <line x1="0" y1="7" x2="34" y2="7" stroke="currentColor" strokeWidth="3.4" />
          </svg>
          선이 굵을수록 겹치는 태그가 많습니다
        </span>
      </div>

      <div data-chrome className="absolute right-5 bottom-5 flex w-[270px] flex-col items-end gap-2">
        {centerDoc && (
          <section aria-label="가운데 문서" className={cn(panel, 'w-full rounded-xl p-3.5')}>
            <h2 className="line-clamp-2 text-[15px] leading-snug font-bold [overflow-wrap:anywhere]">{centerDoc.title}</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-sub [overflow-wrap:anywhere]">
              {centerDoc.tags.map((t) => t.name).join(', ') || '태그 없음'}
              <br />
              {index.degree(centerDoc.id) === 0
                ? '이어진 문서가 없습니다'
                : `이어진 문서 ${index.degree(centerDoc.id)}개 중 ${[...now.shown.keys()].filter((id) => index.shared(centerDoc.id, id)).length}개를 보고 있습니다`}
            </p>
            <button type="button" onClick={() => onOpen(centerDoc.id)} className="mt-2.5 h-8 rounded-md bg-rose px-3 text-[13px] font-semibold text-rose-ink hover:bg-pink">
              문서 열기
            </button>
          </section>
        )}
        <div className={cn(panel, 'flex items-center gap-1 p-1')}>
          <Button
            variant="ghost"
            aria-pressed={allNames}
            onClick={() => setAllNames((v) => !v)}
            className={cn('h-8 rounded-md px-3 text-xs hover:bg-hover', allNames ? 'bg-selected text-accent-text' : 'text-sub')}
          >
            제목 모두 보기
          </Button>
          <Button variant="ghost" className={stepButton} onClick={() => size && zoomAt(0.8, size.width / 2, size.height / 2)} aria-label="축소">
            <Minus aria-hidden />
          </Button>
          <Button variant="ghost" className={stepButton} onClick={() => size && zoomAt(1.25, size.width / 2, size.height / 2)} aria-label="확대">
            <Plus aria-hidden />
          </Button>
          <Button variant="ghost" className={stepButton} onClick={fit} aria-label="화면에 맞추기" title="화면에 맞추기">
            <Maximize aria-hidden />
          </Button>
        </div>
      </div>
    </main>
  )
}

function LinePath({ line, hot, dim }: { line: Line; hot: string | null; dim: boolean }) {
  const on = hot !== null && (line.a === hot || line.b === hot)
  const plain = dim ? 0.15 : line.mine ? 0.8 : 0.3
  return (
    <path
      stroke={on || (line.mine && hot === null) ? 'var(--tie)' : 'var(--mauve)'}
      strokeWidth={line.dashed ? 1.4 : 1.2 + (line.shared - 1) * 2}
      strokeDasharray={line.dashed ? '2 5' : undefined}
      opacity={hot === null ? plain : on ? 0.95 : 0.07}
    />
  )
}

const NAME_STYLE = {
  main: { fontWeight: 700, fill: 'var(--text)' },
  pack: { fontWeight: 600, fill: 'var(--accent-text)' },
  title: { fontWeight: 400, fill: 'var(--sub)' },
}

const Names = memo(function Names({ names }: { names: Name[] }) {
  return (
    <g aria-hidden textAnchor="middle" className="pointer-events-none" style={{ paintOrder: 'stroke' }} strokeLinejoin="round">
      {names.map(({ key, kind, x, y, text, size }) => (
        <text key={key} x={x} y={y} fontSize={size} {...NAME_STYLE[kind]} stroke="var(--bg)" strokeWidth={size * 0.3}>
          {text}
        </text>
      ))}
    </g>
  )
})
