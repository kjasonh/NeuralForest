import { useLayoutEffect, useRef, useState } from 'react'
import { BoxBack, BoxFront, type BoxLook } from '@/components/packs/Box'
import { PACK, PackCover, TornCover } from '@/components/packs/PackArt'
import { pressKeys } from '@/components/packs/Shelf'
import { EASE, isCalm } from '@/lib/packs/motion'

/* 상자 하나를 열어 카드팩을 늘어놓은 화면입니다. 카드팩을 누르면 가운데로 와서 뜯깁니다. */

const W = 1240
const H = 740
/** 뜯길 때 팩이 놓이는 자리와 크기 */
const TORN = { x: W / 2 - PACK.width, y: 170, scale: 2 }
/** 팩이 가운데로 와서 카드가 나오기까지(밀리초) */
const TEAR = 400

/** 화면에서 뜯긴 팩의 자리. 카드가 여기서 나옵니다. */
export function tornAt(width: number, height: number) {
  const k = Math.min(width / W, height / H)
  return {
    x: width / 2,
    y: height / 2 + (TORN.y + (PACK.height * TORN.scale) / 2 - H / 2) * k,
    width: PACK.width * TORN.scale * k,
  }
}

function spotsOf(count: number) {
  const two = count > 5
  const first = two ? Math.ceil(count / 2) : count
  const scale = two ? 1.54 : 1.95
  const gap = Math.min(two ? 192 : 230, (W - 90) / first)
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / first)
    const inRow = row > 0 ? count - first : first
    return { x: W / 2 + ((i % first) - (inRow - 1) / 2) * gap - (PACK.width * scale) / 2, y: two ? 66 + row * 240 : 120, scale }
  })
}

interface Props {
  look: BoxLook
  onOpenPack: (tag: string) => void
}

export function OpenBox({ look, onOpenPack }: Props) {
  const spots = spotsOf(look.covers.length)
  const [torn, setTorn] = useState<number | null>(null)
  const pack = useRef<SVGGElement>(null)
  const strip = useRef<SVGGElement>(null)
  const done = useRef(onOpenPack)
  useLayoutEffect(() => {
    done.current = onOpenPack
  })

  const press = (i: number) => {
    if (torn !== null) return
    if (isCalm()) onOpenPack(look.covers[i].tag)
    else setTorn(i)
  }

  const tornTag = torn === null ? null : look.covers[torn]?.tag
  useLayoutEffect(() => {
    if (tornTag == null || !pack.current || !strip.current) return
    const { x, y, scale } = spots[torn!]
    const at = (left: number, top: number, size: number) => `translate(${left}px, ${top}px) scale(${size})`
    pack.current.animate([{ transform: at(x, y, scale) }, { transform: at(TORN.x, TORN.y, TORN.scale) }], {
      duration: 380,
      easing: EASE,
      fill: 'both',
    })
    strip.current.animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: 'translate(9px, 2px) rotate(3deg)', opacity: 0 },
      ],
      { duration: 200, delay: 230, easing: 'ease-out', fill: 'both' },
    )
    const timer = setTimeout(() => done.current(tornTag), TEAR)
    return () => clearTimeout(timer)
    // 뜯기 시작한 순간의 자리만 씁니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tornTag])

  return (
    <div data-world className="absolute inset-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="size-full" role="group" aria-label={`상자 ${look.name}`}>
        <g className={torn === null ? undefined : 'pack-away'}>
          <g transform={`translate(${W / 2} ${H - 6}) scale(1.6)`}>
            <BoxBack color={look.color} height={spots.length > 5 ? 92 : 140} />
          </g>
          {look.covers.map((cover, i) => (
            <g key={cover.tag} transform={`translate(${spots[i].x} ${spots[i].y}) scale(${spots[i].scale})`}>
              <g
                role="button"
                tabIndex={0}
                data-k={`h:${cover.tag}`}
                aria-label={`카드팩 ${cover.tag} 열기, 문서 ${cover.docs}개`}
                className="pack-unit pack-enter"
                style={{ animationDelay: `${i * 10}ms`, visibility: torn === i ? 'hidden' : undefined }}
                onClick={() => press(i)}
                onKeyDown={pressKeys(() => press(i))}
              >
                <g className="box-rise">
                  <rect className="pack-ring" x="-4" y="-4" width={PACK.width + 8} height={PACK.height + 8} rx="4" fill="transparent" />
                  <PackCover {...cover} />
                </g>
              </g>
            </g>
          ))}
          <g className="pointer-events-none" transform={`translate(${W / 2} ${H - 6}) scale(1.6)`}>
            <BoxFront {...look} />
          </g>
        </g>
        {torn !== null && look.covers[torn] && (
          <g ref={pack} aria-hidden className="pointer-events-none">
            <TornCover look={look.covers[torn]} part="main" />
            <g ref={strip}>
              <TornCover look={look.covers[torn]} part="strip" />
            </g>
          </g>
        )}
      </svg>
    </div>
  )
}
