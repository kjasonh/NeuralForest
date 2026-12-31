import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { CardBottom, CardTop, Excerpt, frameStyle, type CardLook } from '@/components/Card'
import { MarkdownPages, PdfOriginal, ScanNote } from '@/components/Reader'
import type { Doc } from '@/lib/documents/types'
import { usePreview } from '@/lib/documents/use-preview'
import { CARD, FACE, PANEL, pictureSpot, RIM, WINDOW } from '@/lib/packs/card'
import { cn } from '@/lib/utils'
import { clamp, isCalm, moveSpring, SPRINGS, substeps, type Value } from '@/lib/packs/motion'

/*
 * 카드가 있던 자리에서 문서로 커지고, 닫으면 그 자리로 돌아갑니다. (디자인 명세서 7장, CP-07)
 */

export interface Origin {
  x: number
  y: number
  s: number
}

interface Props {
  look: CardLook
  /** 연 카드가 있던 팩 */
  here: string
  /** 카드팩이나 그래프가 놓인 칸 */
  stage: RefObject<HTMLElement | null>
  /** 커지기 시작한 자리. 닫는 중이면 돌아갈 자리입니다. */
  origin: (closing: boolean) => Origin | null
  closing: boolean
  onClose: () => void
  onClosed: () => void
  /** 카드가 문서로 커지는 동안 원래 카드를 감춥니다. */
  onCover: (covered: boolean) => void
  onLoadPages: (docId: string) => Promise<void>
  onOpenOriginal: (doc: Pick<Doc, 'id' | 'file' | 'driveFileId'>) => Promise<string>
  /** 오른쪽 문서 정보 */
  children: ReactNode
}

const MARGIN = 24
const mix = (a: number, b: number, k: number) => a + (b - a) * k

export function DocumentSheet({
  look,
  here,
  stage,
  origin,
  closing,
  onClose,
  onClosed,
  onCover,
  onLoadPages,
  onOpenOriginal,
  children,
}: Props) {
  const { doc } = look
  const isPdf = doc.type === 'pdf'
  const veil = useRef<HTMLDivElement>(null)
  /** 카드에서 문서로 커지는 둥근 창 */
  const shape = useRef<HTMLElement>(null)
  /** 창 안의 내용. 창이 움직여도 제자리에 있습니다. */
  const clip = useRef<HTMLDivElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const side = useRef<HTMLDivElement>(null)
  const top = useRef<HTMLDivElement>(null)
  const low = useRef<HTMLDivElement>(null)
  const mini = useRef<HTMLDivElement>(null)
  const rim = useRef<HTMLDivElement>(null)
  const progress = useRef<Value>({ now: 0, speed: 0 })
  const [opened, setOpened] = useState(false)
  // 열어 둔 채 다른 문서로 바꾸면 살짝 겹치며 나타납니다.
  const [firstId] = useState(doc.id)
  const swap = doc.id === firstId ? '' : 'animate-[swap-in_.2s]'
  const latest = useRef({ origin, onClosed, onCover })
  useLayoutEffect(() => {
    latest.current = { origin, onClosed, onCover }
  })

  useLayoutEffect(() => {
    const area = stage.current!
    const parts = [veil, shape, clip, scroll, page, side, top, low, mini, rim].map((ref) => ref.current)
    if (parts.some((part) => part === null)) return
    const value = progress.current
    const to = closing ? 0 : 1
    const spring = closing ? SPRINGS.close : SPRINGS.open
    // 스크롤을 내린 채 닫아도 보던 곳에서 이어서 줄어듭니다.
    const scrolled = closing ? scroll.current!.scrollTop : 0
    const chrome = [...area.querySelectorAll<HTMLElement>('[data-chrome]')]
    const world = area.querySelector<HTMLElement>('[data-world]')
    let from: Origin = { x: area.clientWidth / 2, y: area.clientHeight / 2, s: 0.1 }
    let frame = 0
    let last = performance.now()

    const paint = () => {
      const p = value.now
      const q = clamp(p, 0, 1)
      const done = q > 0.998 && !closing
      const W = area.clientWidth
      const H = area.clientHeight
      from = latest.current.origin(closing) ?? from
      const { s } = from
      const x0 = from.x - (CARD.width * s) / 2
      const y0 = from.y - (CARD.height * s) / 2
      const x = mix(x0, MARGIN, q)
      const y = mix(y0, MARGIN, q)
      const w = mix(CARD.width * s, W - 2 * MARGIN, q)
      const h = mix(CARD.height * s, H - 2 * MARGIN, q)
      const round = mix(8 * s, 16, q)
      // clip-path로 오리면 장면마다 화면만 한 그림을 새로 만들어 그래픽 메모리를 많이 씁니다.
      const window = shape.current!.style
      window.transform = `translate(${x}px, ${y}px)`
      window.width = `${w}px`
      window.height = `${h}px`
      window.borderRadius = `${round}px`
      const inside = clip.current!.style
      inside.width = `${W}px`
      inside.height = `${H}px`
      inside.transform = `translate(${-x}px, ${-y}px)`

      const paper = page.current!
      scroll.current!.style.overflowY = done ? (isPdf ? 'hidden' : 'auto') : 'visible'
      if (done) {
        paper.style.transform = 'none'
        paper.style.opacity = '1'
        paper.style.clipPath = ''
        if (isPdf) clip.current!.style.backgroundColor = 'var(--desk)'
      } else {
        let px = 0
        let py = 0
        for (let e: HTMLElement | null = paper; e && e !== clip.current; e = e.offsetParent as HTMLElement | null) {
          px += e.offsetLeft
          py += e.offsetTop
        }
        const paperWidth = Math.max(1, paper.offsetWidth)
        const spot = isPdf ? pictureSpot(paper.offsetHeight / paperWidth) : { left: 0, top: 0, width: WINDOW.width }
        const start = (spot.width * s) / paperWidth
        const frame = isPdf ? FACE : WINDOW
        const startX = x0 + (frame.left + spot.left) * s
        const startY = y0 + (frame.top + spot.top) * s
        if (isPdf) {
          // 처음에는 카드에 보이던 만큼만 보이고, 커지면서 쪽 전체가 드러납니다.
          const left = clamp(1 - q / 0.25, 0, 1)
          const unit = paperWidth / spot.width
          const cut = (edge: number) => `${Math.max(0, edge * unit * left)}px`
          const right = spot.width + spot.left - FACE.width
          const bottom = paper.offsetHeight / unit + spot.top - FACE.height
          paper.style.clipPath = `inset(${cut(-spot.top)} ${cut(right)} ${cut(bottom)} ${cut(-spot.left)})`
          const from = spot.left < 0 ? '#fff' : 'var(--card-face)'
          clip.current!.style.backgroundColor = `color-mix(in srgb, var(--desk) ${(1 - left) * 100}%, ${from})`
        }
        paper.style.transformOrigin = '0 0'
        paper.style.transform = `translate(${mix(startX, px, p) - px}px, ${mix(startY, py - scrolled, p) - py}px) scale(${mix(start, 1, p)})`
        paper.style.opacity = isPdf ? '1' : String(clamp((q - 0.13) / 0.17, 0, 1))
      }

      // 카드의 위아래 블록과 테두리, 카드 안의 글은 처음에 사라집니다.
      const size = s * (1 + 0.5 * q)
      const pad = PANEL.left * s * (1 - q)
      const middle = x + (w - PANEL.width * size) / 2
      const fade = (element: HTMLElement) => {
        element.style.opacity = String(clamp(1 - q / 0.15, 0, 1))
        return element.style
      }
      // 다 사라진 조각은 그리지 않습니다.
      const gone = q > 0.16
      for (const part of [top, low, mini, rim]) part.current!.style.display = gone ? 'none' : ''
      if (!gone) {
        const head = fade(top.current!)
        head.transform = `translate(${middle}px, ${y + pad}px) scale(${size})`
        const foot = fade(low.current!)
        foot.transform = `translate(${middle}px, ${y + h - pad - PANEL.low * size}px) scale(${size})`
        const small = fade(mini.current!)
        small.transform = `translate(${mix(x0 + WINDOW.left * s, x, q)}px, ${mix(y0 + WINDOW.top * s, y + 40, q)}px) scale(${s * (1 + 1.6 * q)})`
        const edge = fade(rim.current!)
        edge.transform = `translate(${x}px, ${y}px)`
        edge.width = `${w}px`
        edge.height = `${h}px`
        edge.padding = `${RIM * s}px`
        edge.borderRadius = `${round}px`
        edge.setProperty('--card-line-width', `${(PANEL.left - RIM) * s}px`)
        edge.setProperty('--card-line-round', `${Math.max(round - RIM * s, 0)}px`)
      }

      side.current!.style.opacity = String(clamp((q - 0.42) / 0.45, 0, 1))
      side.current!.style.transform = done ? 'none' : `translateX(${(1 - q) * 36}px)`
      veil.current!.style.opacity = String(q)
      if (world) world.style.transform = q > 0 ? `scale(${1 - 0.03 * q})` : ''
      for (const element of chrome) {
        element.style.opacity = String(clamp(1 - q * 2.2, 0, 1))
        element.style.visibility = q > 0.5 ? 'hidden' : 'visible'
      }
      latest.current.onCover(p > 0.0005)
    }

    const moving = [shape.current!, clip.current!, page.current!, side.current!, top.current!, low.current!, mini.current!, world]
    const lighten = (on: boolean) => {
      for (const part of moving) if (part) part.style.willChange = on ? 'transform, opacity' : ''
    }
    const finish = () => {
      lighten(false)
      if (closing) latest.current.onClosed()
      else setOpened(true)
    }
    const tick = (now: number) => {
      const { count, dt } = substeps(last, now)
      last = now
      let busy = false
      for (let i = 0; i < count; i++) busy = moveSpring(value, to, spring, dt, 0.0012)
      paint()
      if (busy) frame = requestAnimationFrame(tick)
      else finish()
    }

    if (closing) setOpened(false)
    if (isCalm()) progress.current = Object.assign(value, { now: to, speed: 0 })
    paint()
    if (value.now === to) finish()
    else {
      lighten(true)
      frame = requestAnimationFrame(tick)
    }
    const observer = new ResizeObserver(paint)
    observer.observe(area)
    return () => {
      cancelAnimationFrame(frame)
      lighten(false)
      observer.disconnect()
    }
  }, [closing, doc.id, isPdf, stage])

  // 닫히거나 보기를 바꾸면 뒤의 화면을 되돌립니다.
  useLayoutEffect(() => {
    const area = stage.current!
    const { current } = latest
    return () => {
      current.onCover(false)
      const world = area.querySelector<HTMLElement>('[data-world]')
      if (world) world.style.transform = ''
      for (const element of area.querySelectorAll<HTMLElement>('[data-chrome]')) {
        element.style.opacity = ''
        element.style.visibility = ''
      }
    }
  }, [stage])

  // 열면 닫기 버튼에 초점을 둡니다. 다른 문서로 바꾸면 처음부터 보여 줍니다.
  useEffect(() => {
    side.current?.querySelector<HTMLElement>('[data-close]')?.focus({ preventScroll: true })
    if (scroll.current) scroll.current.scrollTop = 0
  }, [doc.id])

  /** 초점이 문서 밖으로 나가려 하면 반대쪽 끝으로 돌려보냅니다. */
  const wrap = (toEnd: boolean) => {
    const all = [...clip.current!.querySelectorAll<HTMLElement>('button, a[href], input, select, iframe')].filter(
      (element) => element.tabIndex >= 0 && element.getClientRects().length > 0 && !element.hasAttribute('disabled'),
    )
    all.at(toEnd ? -1 : 0)?.focus()
  }

  const piece = 'pointer-events-none absolute top-0 left-0 origin-top-left overflow-hidden'
  return (
    <div className="absolute inset-0 z-[200]">
      <div ref={veil} onClick={onClose} className="absolute inset-0 bg-veil opacity-0" />
      <section
        ref={shape}
        role="dialog"
        aria-modal="true"
        aria-label={doc.title}
        className="absolute top-0 left-0 size-0 overflow-clip"
      >
        <div ref={clip} className={`absolute top-0 left-0 ${isPdf ? '' : 'bg-card-face'}`}>
          <span tabIndex={0} onFocus={() => wrap(true)} />
          <div className="absolute inset-6 grid grid-cols-[minmax(0,1fr)_min(300px,50%)]">
            <div ref={scroll} className="thin-scroll relative min-h-0">
              {isPdf ? (
                <div className="flex h-full flex-col">
                  {doc.status === 'no_text' && <ScanNote />}
                  <div data-pdf className="relative min-h-0 flex-1 bg-desk [&:not(:fullscreen)]:bg-transparent">
                    <div key={doc.id} ref={page} className="relative mx-auto mt-7 w-full max-w-[600px]">
                      <div className={swap}>
                        <Picture doc={doc} />
                      </div>
                    </div>
                    <PdfOriginal key={`${doc.id} ${doc.driveFileId}`} doc={doc} opened={opened} onOpenOriginal={onOpenOriginal} />
                  </div>
                </div>
              ) : (
                <div key={doc.id} ref={page} className="mx-auto w-full max-w-[680px]">
                  <article className={`px-10 pt-12 pb-20 ${swap}`}>
                    <h2 className="mb-7 text-[30px] leading-[1.3] font-bold tracking-[-0.03em] text-pretty">{doc.title}</h2>
                    <MarkdownPages doc={doc} onLoadPages={onLoadPages} />
                  </article>
                </div>
              )}
            </div>
            <div ref={side} className="min-h-0 opacity-0">
              {children}
            </div>
          </div>
          <div ref={mini} aria-hidden className={cn(piece, 'bg-card-face', isPdf && 'hidden')} style={{ width: WINDOW.width, height: WINDOW.height }}>
            <Excerpt doc={doc} />
          </div>
          <div ref={top} aria-hidden className={piece} style={{ width: PANEL.width, height: PANEL.top }}>
            <CardTop title={doc.title} color={look.color} />
          </div>
          <div ref={low} aria-hidden className={piece} style={{ width: PANEL.width, height: PANEL.low }}>
            <CardBottom {...look} here={here} />
          </div>
          <div ref={rim} aria-hidden className="pointer-events-none absolute top-0 left-0">
            <div className="card-rim absolute inset-0 rounded-[inherit] p-[inherit]" style={frameStyle(look.tier)} />
            <div className="card-line size-full rounded-(--card-line-round)" />
          </div>
          <span tabIndex={0} onFocus={() => wrap(false)} />
        </div>
      </section>
    </div>
  )
}

/** 원본이 오기 전에 먼저 커지는 첫 쪽입니다. */
function Picture({ doc }: { doc: Doc }) {
  const url = usePreview(doc)
  if (!url) return <div className="grid h-[849px] w-full place-items-center bg-[#fbfafa] text-2xl text-[#6d656b]">PDF</div>
  // eslint-disable-next-line @next/next/no-img-element -- 브라우저 안에서 만든 주소라 Next의 그림 기능을 쓰지 않습니다.
  return <img src={url} alt="" draggable={false} className="w-full bg-white" />
}
