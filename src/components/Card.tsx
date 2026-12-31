import { memo, useState, type CSSProperties } from 'react'
import type { Doc } from '@/lib/documents/types'
import { usePreview } from '@/lib/documents/use-preview'
import { chipsOf, excerptBlocks, FACE, PAPER, pictureSpot, WINDOW } from '@/lib/packs/card'
import { PACK_COLORS, PLAIN_BLOCK, TIER_FRAMES, TIER_NAMES } from '@/lib/packs/palette'
import type { Tier } from '@/lib/packs/types'

/** 카드 하나를 그리는 데 필요한 값입니다. */
export interface CardLook {
  doc: Doc
  tier: Tier
  /** 이어진 문서 수 */
  degree: number
  /** 대표 팩 */
  home?: string
  /** 대표 팩이 든 큰 팩의 색 번호. 팩에 없으면 null입니다. */
  color: number | null
}

export const typeLabel = ({ type, pageCount }: Pick<Doc, 'type' | 'pageCount'>) =>
  type === 'pdf' ? `PDF, ${pageCount}쪽` : 'MD'

export function blockColor(color: number | null): string {
  const { light, dark } = color === null ? PLAIN_BLOCK : { light: PACK_COLORS[color].light.block, dark: PACK_COLORS[color].dark.block }
  return `light-dark(${light}, ${dark})`
}

export const frameStyle = (tier: Tier): CSSProperties => ({
  background: TIER_FRAMES[tier],
  backgroundSize: tier === 0 ? '260% 100%' : '100% 100%',
})

/** 읽어 줄 이름. 예: "표본 크기 정하는 법 열기, MD, 대표 팩 실험설계, 금 등급" */
export const cardLabel = ({ doc, home, tier }: CardLook) =>
  [`${doc.title} 열기`, doc.type.toUpperCase(), home && `대표 팩 ${home}`, `${TIER_NAMES[tier]} 등급`].filter(Boolean).join(', ')

export const Crown = () => (
  <svg width="11" height="9" viewBox="0 0 12 10" fill="currentColor" aria-hidden className="flex-none">
    <path d="M1 8.8L.6 2.6l3 2.2L6 1l2.4 3.8 3-2.2L11 8.8z" />
  </svg>
)

/**
 * 카드 한 장의 안쪽입니다. 232 × 400px인 상자 안에 넣고, 바깥 상자에 frameStyle을 줍니다.
 * 버튼 안에도 들어가므로 span만 씁니다.
 */
export const CardFace = memo(function CardFace({ here, ...card }: CardLook & { here?: string }) {
  return (
    <>
      <span className="absolute inset-[3px] isolate flex flex-col gap-1.5 overflow-hidden rounded-[5px] bg-card-line p-[3px]">
        <CardTop title={card.doc.title} color={card.color} />
        <CardWindow doc={card.doc} />
        <CardBottom {...card} here={here} />
      </span>
      <span data-sheen aria-hidden className="card-sheen pointer-events-none absolute inset-0 rounded-[8px] opacity-0" />
    </>
  )
})

export function CardTop({ title, color }: { title: string; color: number | null }) {
  return (
    <span className="relative z-1 block h-8 flex-none rounded-[3px] px-3 py-[5.5px]" style={{ background: blockColor(color) }}>
      <span title={title} className="block truncate text-[16px] leading-[21px] font-bold tracking-[-0.03em]">
        {title}
      </span>
    </span>
  )
}

/** 종이는 두 판의 모서리 밑까지 깔고, MD 글은 두 판 사이에만 둡니다. */
function CardWindow({ doc }: { doc: Doc }) {
  return (
    <span aria-hidden className="relative block min-h-0 flex-1">
      <span className="absolute inset-x-0 block overflow-hidden bg-card-face" style={{ top: PAPER.top - WINDOW.top, height: PAPER.height }}>
        {doc.type === 'pdf' && (
          <span className="absolute inset-x-0 block" style={{ top: FACE.top - PAPER.top, height: FACE.height }}>
            <FirstPage doc={doc} />
          </span>
        )}
      </span>
      {doc.type === 'md' && <Excerpt doc={doc} />}
    </span>
  )
}

function FirstPage({ doc }: { doc: Doc }) {
  const url = usePreview(doc)
  const [ratio, setRatio] = useState(1.4)
  if (!url) return <span className="absolute inset-0 grid place-items-center bg-[#fbfafa] text-[13px] text-[#6d656b]">PDF</span>
  const spot = pictureSpot(ratio)
  // 세로 쪽의 위아래 빈 곳은 같은 그림의 여백을 이어 붙여 종이색을 맞춥니다.
  const paper = ratio >= 1 ? { background: `#fff url("${url}") ${spot.left}px ${spot.top}px / ${spot.width}px auto repeat-y` } : undefined
  return (
    <span className="absolute inset-0 block" style={paper}>
      {/* eslint-disable-next-line @next/next/no-img-element -- 브라우저 안에서 만든 주소라 Next의 그림 기능을 쓰지 않습니다. */}
      <img
        src={url}
        alt=""
        draggable={false}
        onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => setRatio(naturalHeight / naturalWidth)}
        className="absolute max-w-none"
        style={spot}
      />
    </span>
  )
}

export function Excerpt({ doc }: { doc: Doc }) {
  return (
    <span className="card-fade absolute inset-0 block overflow-hidden px-3 pt-[3px] [overflow-wrap:anywhere]">
      {excerptBlocks(doc.excerpt, doc.title).map(({ kind, text }, i) =>
        kind === 'heading' ? (
          <span key={i} className="mt-[7px] mb-0.5 block text-[12px] leading-[17px] font-bold">
            {text}
          </span>
        ) : kind === 'item' ? (
          <span
            key={i}
            className="relative mb-[3px] block pl-2.5 text-[11.5px] leading-[17px] before:absolute before:top-[7px] before:left-px before:size-1 before:rounded-full before:bg-mauve"
          >
            {text}
          </span>
        ) : (
          <span key={i} className="mb-[5px] block text-[11.5px] leading-[17px]">
            {text}
          </span>
        ),
      )}
    </span>
  )
}

export function CardBottom({ doc, degree, home, color, here }: CardLook & { here?: string }) {
  const waiting = doc.status === 'analyzing' && !doc.unsaved
  const chips = doc.tags.length > 0
    ? chipsOf(doc.tags, home, here)
    : [{ name: waiting ? '태그 붙이는 중' : '태그 없음', look: 'none' as const }]
  const mark = doc.unsaved ? '저장 실패' : waiting ? '분석 중' : null
  return (
    <span className="relative z-1 flex h-[111px] flex-none flex-col gap-2 rounded-[3px] px-3 py-[10.5px]" style={{ background: blockColor(color) }}>
      <span className="line-clamp-2 h-9 flex-none text-[13px] leading-[18px] tracking-[-0.02em] [overflow-wrap:anywhere]">
        {doc.summary}
      </span>
      <span className="flex h-[22px] gap-[5px] overflow-hidden">
        {chips.map(({ name, look }) => (
          <span
            key={name}
            className={`card-chip card-chip-${look} inline-flex h-[22px] max-w-[196px] flex-none items-center gap-1 rounded-[11px] border px-2 text-[12px] leading-none font-medium whitespace-nowrap`}
          >
            {look === 'home' && <Crown />}
            <span className="truncate leading-[16px]">{name}</span>
          </span>
        ))}
      </span>
      <span className="flex justify-between gap-2 text-[12px] leading-[16px] whitespace-nowrap text-card-soft">
        <span>{typeLabel(doc)}</span>
        {mark ? (
          <span className="text-card-mark">{mark}</span>
        ) : (
          <span>연결 {degree}</span>
        )}
      </span>
    </span>
  )
}
