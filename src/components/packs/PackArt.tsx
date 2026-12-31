import { memo, type CSSProperties } from 'react'
import { layoutName, treeArt } from '@/lib/packs/cover'
import { PACK_COLORS } from '@/lib/packs/palette'

/*
 * 카드팩 표지의 그림입니다. (docs/NeuralForest_pack_design)
 * 조각은 PackDefs에 한 번만 두고 모든 카드팩이 함께 씁니다. 색은 큰 팩의 색 하나에서 globals.css가 계산합니다.
 */

/** 표지의 크기. 1 : 1.95입니다. */
export const PACK = { width: 74, height: 144.3 }
const TREES = '/pack-trees.svg'

const HOLE = 'M39.7 7.2a2.7 2.7 0 1 0-5.4 0a2.7 2.7 0 1 0 5.4 0z'
const TOP_BAND = `M.8 0H66L67.5 2.9L69 0H73.2Q74 0 74 .8V13H0V.8Q0 0 .8 0z${HOLE}`
const OUTLINE =
  'M.8 0H66L67.5 2.9L69 0H73.2Q74 0 74 .8V13C74 18.5 72.8 20.5 72.8 29V119.8C72.8 128.3 74 130.3 74 135.8V143.5Q74 144.3 73.2 144.3H69L67.5 141.4L66 144.3H.8Q0 144.3 0 143.5V135.8C0 130.3 1.2 128.3 1.2 119.8V29C1.2 20.5 0 18.5 0 13V.8Q0 0 .8 0z'
const INK = { stroke: '#3a262c', strokeWidth: 0.55, strokeOpacity: 0.3 }

export function PackDefs() {
  return (
    <svg width="0" height="0" aria-hidden focusable="false" className="absolute">
      <defs>
        <linearGradient id="pack-silver" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#c3cad1" />
          <stop offset=".25" stopColor="#dde2e6" />
          <stop offset=".5" stopColor="#f8fafb" />
          <stop offset=".75" stopColor="#dde2e6" />
          <stop offset="1" stopColor="#c3cad1" />
        </linearGradient>
        <linearGradient id="pack-holo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f59fbb" />
          <stop offset=".2" stopColor="#f7d98a" />
          <stop offset=".4" stopColor="#9be0b8" />
          <stop offset=".6" stopColor="#86c4f3" />
          <stop offset=".8" stopColor="#b99bf2" />
          <stop offset="1" stopColor="#f59fbb" />
        </linearGradient>
        <linearGradient id="box-shade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1c1015" stopOpacity="0" />
          <stop offset="1" stopColor="#1c1015" stopOpacity=".12" />
        </linearGradient>
        <clipPath id="pack-body">
          <path d="M0 13H74C74 18.5 72.8 20.5 72.8 29V119.8C72.8 128.3 74 130.3 74 135.8H0C0 130.3 1.2 128.3 1.2 119.8V29C1.2 20.5 0 18.5 0 13z" />
        </clipPath>
        {/* 칼집을 잇는 세로선에서 뜯깁니다. */}
        <clipPath id="tear-main">
          <rect x="-2" y="-2" width="69.5" height="150" />
        </clipPath>
        <clipPath id="tear-strip">
          <rect x="67.5" y="-2" width="9" height="150" />
        </clipPath>
        <symbol id="pack-back" overflow="visible">
          <g clipPath="url(#pack-body)">
            <rect y="13" width="74" height="122.8" fill="var(--pack-bg)" />
            <circle cx="37" cy="81" r="28.6" fill="var(--pack-moon)" stroke="url(#pack-holo)" strokeWidth="2.1" />
            <path
              d="M-8 115.7Q18.3 108 42.5 114.6T82 111.3V136H-8z"
              fill="var(--pack-hill-back)"
              style={{ transform: 'translateY(calc(var(--pack-hill-shift, 0) * 1px))' }}
            />
          </g>
        </symbol>
        <symbol id="pack-front" overflow="visible">
          <path d="M-8 123.4Q37 116.2 82 123.4V136H-8z" fill="var(--pack-hill-front)" clipPath="url(#pack-body)" />
          <path fill="url(#pack-silver)" fillRule="evenodd" d={TOP_BAND} />
          <path fill="url(#pack-silver)" d="M0 135.8H74V143.5Q74 144.3 73.2 144.3H69L67.5 141.4L66 144.3H.8Q0 144.3 0 143.5z" />
          <path d="M0 4H74M0 140.3H74" stroke="#8d97a1" strokeOpacity=".45" strokeWidth=".4" />
          <path d="M0 13H74M0 135.8H74" stroke="#3a262c" strokeOpacity=".18" strokeWidth=".5" />
          <path fill="none" {...INK} d={OUTLINE + HOLE} />
        </symbol>
        {/* 진열대에서는 보이는 윗부분만 그립니다. 표지를 모두 그리면 스크롤이 느려집니다. */}
        <symbol id="pack-head" overflow="visible">
          <path d="M0 13H74C74 18.5 72.8 20.5 72.8 29V63H1.2V29C1.2 20.5 0 18.5 0 13z" fill="var(--pack-bg)" />
          <path d="M14.8 63A28.6 28.6 0 0 1 59.2 63" fill="var(--pack-moon)" stroke="url(#pack-holo)" strokeWidth="2.1" />
          <path fill="url(#pack-silver)" fillRule="evenodd" d={TOP_BAND} />
          <path d="M0 4H74" stroke="#8d97a1" strokeOpacity=".45" strokeWidth=".4" />
          <path
            fill="none"
            {...INK}
            d={`M1.2 63V29C1.2 20.5 0 18.5 0 13V.8Q0 0 .8 0H66L67.5 2.9L69 0H73.2Q74 0 74 .8V13C74 18.5 72.8 20.5 72.8 29V63M0 13H74${HOLE}`}
          />
        </symbol>
        {/* 다른 상자와 많이 겹치는 상자에 붙이는 별 스티커 */}
        <symbol id="star-sticker" overflow="visible">
          <circle cy=".9" r="16" fill="#2b171c" opacity=".16" />
          <circle r="16" fill="#fff" />
          <circle r="14.2" fill="#c4476a" />
          <circle r="12.4" fill="none" stroke="#fffaf7" strokeWidth=".55" opacity=".55" />
          <path d="M0 -7.90L2.41 -3.32L7.51 -2.44L3.90 1.27L4.64 6.39L0 4.10L-4.64 6.39L-3.90 1.27L-7.51 -2.44L-2.41 -3.32z" transform="translate(0 .55)" fill="#fffaf7" stroke="#fffaf7" strokeWidth="1.9" strokeLinejoin="round" />
        </symbol>
      </defs>
      {/* 처음 여는 상자에서 나무가 늦게 뜨지 않게 미리 받아 둡니다. */}
      <use href={`${TREES}#tree-round-1-1`} />
    </svg>
  )
}

export interface CoverLook {
  tag: string
  tree: number
  /** 든 문서 수. 나무가 자란 정도입니다. */
  docs: number
  /** 큰 팩의 색 번호 */
  color: number
  /** 찾는 중이면 맞는 문서 수 */
  found: number | null
}

const skin = (color: number, hill = 0) =>
  ({
    '--box-light': PACK_COLORS[color].light.block,
    '--box-dark': PACK_COLORS[color].dark.block,
    '--pack-hill-shift': hill,
  }) as CSSProperties

function Art({ tree, docs }: Pick<CoverLook, 'tree' | 'docs'>) {
  const { id, flipped } = treeArt(tree, docs)
  return (
    <>
      <use href="#pack-back" />
      <use
        href={`${TREES}#${id}`}
        transform={`translate(-3.7 1.8) scale(1.1)${flipped ? ' translate(74 0) scale(-1 1)' : ''}`}
      />
      <use href="#pack-front" />
    </>
  )
}

function Words({ tag, docs, found }: Pick<CoverLook, 'tag' | 'docs' | 'found'>) {
  const { size, lines } = layoutName(tag)
  const two = lines.length > 1
  return (
    <>
      <g className="pack-name" fontSize={size.toFixed(2)}>
        {lines.map((line, i) => (
          <text key={i} x="37" y={two ? 24 + i * 12 : 31.5}>
            {line}
          </text>
        ))}
      </g>
      <text className="pack-count" x="37" y={two ? 46.3 : 42.5}>
        문서 {found === null ? docs : `${found} / ${docs}`}
      </text>
    </>
  )
}

/** 카드팩의 표지입니다. SVG 안에 넣습니다. headOnly면 진열대에 꽂힌 윗부분만 그립니다. */
export const PackCover = memo(function PackCover({ tag, tree, docs, color, found, headOnly = false }: CoverLook & { headOnly?: boolean }) {
  return (
    <g className="pack-cover" style={skin(color, treeArt(tree, docs).hill)} opacity={found === 0 ? 0.3 : undefined}>
      <title>{tag}</title>
      {headOnly ? <use href="#pack-head" /> : <Art tree={tree} docs={docs} />}
      <Words tag={tag} docs={docs} found={found} />
    </g>
  )
})

/** 뜯긴 쪽과 남은 쪽입니다. */
export function TornCover({ look, part }: { look: CoverLook; part: 'main' | 'strip' }) {
  return (
    <g className="pack-cover" style={skin(look.color, treeArt(look.tree, look.docs).hill)}>
      <g clipPath={`url(#tear-${part})`}>
        <Art tree={look.tree} docs={look.docs} />
      </g>
      {part === 'main' && <Words {...look} />}
    </g>
  )
}
