import { memo } from 'react'
import { PackCover, type CoverLook } from '@/components/packs/PackArt'
import { clipText } from '@/lib/packs/cover'
import { PACK_COLORS } from '@/lib/packs/palette'

/* 진열 상자의 그림입니다. 상자 아래 가운데가 (0, 0)입니다. */

export const BOX_WIDTH = 368
const LIP = 62
const STEP = 58
const PER_ROW = 4
const CELL = 85

export const boxRows = (packs: number) => Math.ceil(packs / PER_ROW)
export const boxHeight = (packs: number) => LIP + boxRows(packs) * STEP + 24

const paint = (color: number) => `light-dark(${PACK_COLORS[color].light.block}, ${PACK_COLORS[color].dark.block})`
const deep = (color: number, by: number) => `color-mix(in srgb, ${paint(color)} ${100 - by}%, light-dark(#5a3c46, #fff))`

export interface BoxLook {
  color: number
  /** 상자에 적을 이름 */
  name: string
  no: number
  of: number
  docs: number
  covers: CoverLook[]
  /** 카드팩과 문서 수 대신 적을 말 */
  note?: string
}

/** 상자에 적을 이름의 폭입니다. 번호가 있으면 그만큼 좁습니다. */
export const nameRoom = (of: number) => BOX_WIDTH - 40 - (of > 1 ? of * 27 + 8 : 0)
export const NAME_SIZE = 17

export function BoxFront({ color, name, no, of, docs, covers, note }: BoxLook) {
  return (
    <>
      <rect x={-BOX_WIDTH / 2} y={-LIP} width={BOX_WIDTH} height={LIP} rx="7" fill={paint(color)} />
      <path d={`M${-BOX_WIDTH / 2 + 7} ${-LIP + 0.75}h${BOX_WIDTH - 14}`} stroke="light-dark(#fff, #ffffff40)" strokeWidth="1.5" opacity=".8" />
      <text x={-BOX_WIDTH / 2 + 20} y="-32" fontSize={NAME_SIZE} fontWeight="700" fill="var(--text)">
        {clipText(name, nameRoom(of), NAME_SIZE)}
      </text>
      <text x={-BOX_WIDTH / 2 + 20} y="-13" fontSize="12" fontWeight={note ? 700 : 400} fill="var(--text)" opacity={note ? 1 : 0.8}>
        {note ?? `카드팩 ${covers.length} · 문서 ${docs}`}
      </text>
      {of > 1 && <Numbers color={color} no={no} of={of} />}
    </>
  )
}

/** 몇 번째 상자인지 동그라미로 보여 줍니다. 많으면 글자로 줄입니다. */
function Numbers({ color, no, of }: Pick<BoxLook, 'color' | 'no' | 'of'>) {
  if (of > 5) {
    return (
      <text x={BOX_WIDTH / 2 - 20} y="-26" textAnchor="end" fontSize="13" fontWeight="600" fill="var(--text)">
        {no} / {of}
      </text>
    )
  }
  return Array.from({ length: of }, (_, i) => {
    const x = BOX_WIDTH / 2 - 30 - (of - 1 - i) * 27
    const on = i + 1 === no
    return (
      <g key={i}>
        <circle cx={x} cy="-31" r="11.5" fill={on ? 'var(--card-face)' : 'transparent'} stroke={deep(color, on ? 30 : 22)} strokeWidth="1.2" />
        <text x={x} y="-26.7" textAnchor="middle" fontSize="12" fontWeight={on ? 700 : 400} fill="var(--text)" opacity={on ? 1 : 0.75}>
          {i + 1}
        </text>
      </g>
    )
  })
}

/** 상자를 열었을 때 아래에 남는 빈 상자입니다. */
export function BoxBack({ color, height }: { color: number; height: number }) {
  return (
    <>
      <rect x={-BOX_WIDTH / 2 + 4} y={-height} width={BOX_WIDTH - 8} height={height - 10} rx="9" fill={deep(color, 12)} />
      <rect x={-BOX_WIDTH / 2 + 11} y={-height + 7} width={BOX_WIDTH - 22} height={height - 20} rx="5" fill={deep(color, 30)} />
    </>
  )
}

/** 카드팩을 계단처럼 꽂은 상자입니다. 줄마다 투명한 칸막이가 있습니다. */
export const Box = memo(function Box(look: BoxLook) {
  const { color, covers } = look
  const rows = boxRows(covers.length)
  const height = boxHeight(covers.length)
  const half = BOX_WIDTH / 2
  const top = half - 6 - rows * 4
  const inside = deep(color, 36)
  const wide = CELL * 2
  return (
    <>
      <path d={`M${-half} -20L${-top} ${-height + 8}q.6-8 8-8H${top - 8}q7.4 0 8 8L${half} -20z`} fill={deep(color, 16)} />
      <path d={`M${-half + 9} -20L${-top + 8} ${-height + 12}q.4-5 5-5H${top - 13}q4.6 0 5 5L${half - 9} -20z`} fill={inside} />
      {Array.from({ length: rows }, (_, row) => {
        const back = rows - 1 - row
        return (
          <g key={row} transform={`translate(0 ${-LIP - back * STEP}) scale(${1 - back * 0.028} 1)`}>
            <g className="box-rise" style={{ transitionDelay: `${back * 35}ms` }}>
              {covers.slice(row * PER_ROW, (row + 1) * PER_ROW).map((cover, i) => (
                <g key={cover.tag} transform={`translate(${(i - 2) * CELL + 5} -63)`}>
                  <PackCover {...cover} headOnly />
                </g>
              ))}
            </g>
            {back > 0 && <rect x={-wide - 2} width={wide * 2 + 4} height={STEP + 4} fill={inside} />}
            <rect x={-wide} y="-26" width={wide * 2} height="26" fill="url(#box-shade)" />
            {[-1, 0, 1].map((i) => (
              <rect key={i} x={i * CELL - 1.8} y="-66" width="3.6" height="66" rx="1.4" fill="light-dark(#fff, #d9d3d7)" opacity=".62" />
            ))}
            <rect x={-wide} y="-8" width={wide * 2} height={back > 0 ? 10 : 8} fill="light-dark(#fff, #d9d3d7)" opacity=".42" />
          </g>
        )
      })}
      <BoxFront {...look} />
    </>
  )
})
