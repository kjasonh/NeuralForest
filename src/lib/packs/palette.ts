import type { BigPack, Tier } from './types'

/*
 * 큰 팩의 색 열두 가지와 등급 테두리입니다. 값은 디자인 명세서 4장을 따릅니다.
 * 색을 바꾸거나 더하면 palette.test.ts로 글자 대비를 다시 잽니다. 번호를 저장하므로 순서를 바꾸지 않습니다.
 */

export interface Shade {
  /** 카드의 위아래 블록 */
  block: string
  /** 큰 팩의 바탕 */
  bed: string
  /** 큰 팩 원의 선 */
  line: string
}

export interface PackColor {
  name: string
  light: Shade
  dark: Shade
}

const shade = (block: string, bed: string, line: string): Shade => ({ block, bed, line })

export const PACK_COLORS: PackColor[] = [
  { name: '로즈', light: shade('#f4d7de', '#fdf4f6', '#e3c9cf'), dark: shade('#5f474d', '#2f2427', '#755b62') },
  { name: '하늘', light: shade('#cee3f5', '#f1f8fd', '#c1d4e4'), dark: shade('#3f5160', '#21292f', '#536676') },
  { name: '살구', light: shade('#f3dacc', '#fdf5f1', '#e2ccbf'), dark: shade('#5e493d', '#2e2621', '#745e51') },
  { name: '민트', light: shade('#c8e8e1', '#f0f9f7', '#bdd8d2'), dark: shade('#395550', '#1f2a28', '#4d6a65') },
  { name: '라벤더', light: shade('#e5daf2', '#f8f5fc', '#d5cce1'), dark: shade('#534a5e', '#29262e', '#685e74') },
  { name: '이끼', light: shade('#d9e4cd', '#f5f8f1', '#cbd5c0'), dark: shade('#49523e', '#252921', '#5d6752') },
  { name: '산호', light: shade('#fac8c2', '#fdf0ef', '#e7bbb6'), dark: shade('#643d39', '#32211f', '#7a5450') },
  { name: '버터', light: shade('#e6d4ab', '#f7f3e9', '#d5c6a1'), dark: shade('#554724', '#2b2517', '#6b5e3c') },
  { name: '새싹', light: shade('#bae2c4', '#edf6ef', '#afd2b8'), dark: shade('#31523b', '#1c2a20', '#486851') },
  { name: '물빛', light: shade('#aae1ec', '#e9f6f9', '#a1d1db'), dark: shade('#1f515a', '#16292d', '#3a6770') },
  { name: '제비꽃', light: shade('#cbd3fd', '#f1f3fd', '#bec5ea'), dark: shade('#414667', '#222533', '#575d7d') },
  { name: '난초', light: shade('#efc8e5', '#faf0f7', '#debbd4'), dark: shade('#5c3d54', '#2e212b', '#72546a') },
]

/** 팩에 없는 문서의 블록 색 */
export const PLAIN_BLOCK = { light: '#e6e2e4', dark: '#4b474d' }

/** 새 큰 팩의 색입니다. 다른 큰 팩이 쓰지 않는 색에서 무작위로 고르고, 모두 쓰면 겹쳐 씁니다. (CP-03) */
export function pickColor(used: number[], random: () => number = Math.random): number {
  const all = PACK_COLORS.map((_, i) => i)
  const free = all.filter((i) => !used.includes(i))
  const from = free.length > 0 ? free : all
  return from[Math.floor(random() * from.length)]
}

/** 색 바꾸기를 눌렀을 때의 다음 색입니다. 다른 큰 팩이 쓰는 색은 건너뜁니다. */
export function nextColor(groups: Pick<BigPack, 'id' | 'color'>[], id: string): number {
  const now = groups.find((g) => g.id === id)?.color ?? 0
  const used = groups.filter((g) => g.id !== id).map((g) => g.color)
  for (let step = 1; step < PACK_COLORS.length; step++) {
    const color = (now + step) % PACK_COLORS.length
    if (!used.includes(color)) return color
  }
  return (now + 1) % PACK_COLORS.length
}

export const TIER_NAMES: Record<Tier, string> = { 0: '홀로', 1: '금', 2: '은', 3: '동', 4: '기본' }

/** 등급 테두리의 바탕. 기본 등급은 모드마다 달라 CSS에서 정합니다. */
export const TIER_FRAMES: Record<Tier, string> = {
  0: 'linear-gradient(115deg, #f6a9c0, #f8de9a 17%, #a9e6c1 34%, #96cdf4 51%, #c3a9f3 68%, #f6a9c0 84%, #f8de9a)',
  1: 'linear-gradient(125deg, #f6df9c, #c4912f 30%, #fff3cb 48%, #b37e24 66%, #eccb78)',
  2: 'linear-gradient(125deg, #eef1f3, #9aa2ab 30%, #ffffff 48%, #858e97 66%, #d3d9de)',
  3: 'linear-gradient(125deg, #e9b78e, #9a5c31 30%, #f8dcc3 48%, #87502a 66%, #cb9166)',
  4: 'var(--card-rim)',
}
