import type { Doc } from '@/lib/documents/types'
import { CARD } from './card'
import type { PackModel } from './rules'

/* 카드팩 보기의 단계와, 카드팩을 열었을 때 카드가 놓일 자리입니다. 화면을 모르는 순수 함수입니다. */

export interface Nav {
  /** 연 큰 팩 */
  big: string | null
  /** 연 상자의 번호. 1부터입니다. */
  no: number
  /** 연 카드팩 */
  pack: string | null
  /** 팩에 없는 문서를 모두 펼쳤는지 */
  loose: boolean
}

export const TOP: Nav = { big: null, no: 1, pack: null, loose: false }
/** 진열대 아래에 두는 팩에 없는 문서의 수. 넘으면 7장과 더미로 줄입니다. */
export const MAX_LOOSE = 8

export const cardKey = (docId: string, tag: string) => `c:${docId}|${tag}`
export const homeKey = (model: PackModel, docId: string) => cardKey(docId, model.homes.get(docId)?.name ?? '')
/** 태그 이름에도 |가 있을 수 있어 처음 것만 봅니다. 문서 번호에는 없습니다. */
export function splitKey(key: string) {
  const at = key.indexOf('|')
  return { docId: key.slice(2, at), tag: key.slice(at + 1) }
}

export const boxAt = (nav: Nav, model: PackModel) =>
  model.boxes.find((b) => b.group.id === nav.big && b.no === nav.no) ?? model.boxes.findLast((b) => b.group.id === nav.big)

const navOf = (model: PackModel, pack: string): Nav => {
  const box = model.boxes.find((b) => b.tags.includes(pack))!
  return { big: box.group.id, no: box.no, pack, loose: false }
}

/** 문서를 지우거나 태그를 고쳐 사라진 팩을 열어 두지 않게 합니다. */
export function resolveNav(nav: Nav, model: PackModel): Nav {
  if (nav.pack !== null && model.packs.has(nav.pack)) return navOf(model, nav.pack)
  const box = boxAt(nav, model)
  if (box) return { big: box.group.id, no: box.no, pack: null, loose: false }
  return { ...TOP, loose: nav.loose && model.loose.length > MAX_LOOSE && model.groups.length > 0 }
}

/** 문서를 목록에서 열 때 들어갈 자리입니다. */
export function navTo(model: PackModel, docId: string): Nav {
  const home = model.homes.get(docId)
  if (home) return navOf(model, home.name)
  return { ...TOP, loose: model.loose.length > MAX_LOOSE && model.loose.findIndex((d) => d.id === docId) >= MAX_LOOSE - 1 }
}

export const parentOf = (nav: Nav): Nav => (nav.pack !== null ? { ...nav, pack: null } : TOP)
export const isTop = (nav: Nav) => nav.big === null && !nav.loose

/** 카드팩에 든 문서입니다. 겹치는 카드를 빼면 이 팩이 대표인 문서만 남습니다. */
export function cardsIn(model: PackModel, tag: string, showAll: boolean): Doc[] {
  const docs = model.packs.get(tag) ?? []
  return showAll ? docs : docs.filter((d) => model.homes.get(d.id)?.name === tag)
}

const GAP = 30
const HEAD = 76
const FOOT = 60

export interface CardGrid {
  scale: number
  /** 카드의 왼쪽 위 자리 */
  spots: { x: number; y: number }[]
  /** 스크롤할 전체 높이 */
  height: number
}

/** 카드를 격자로 놓습니다. 적으면 크게, 많으면 줄을 늘려 스크롤합니다. */
export function cardGrid(count: number, width: number, height: number): CardGrid {
  const n = Math.max(1, count)
  const scale =
    n <= 4 ? Math.min(1.15, (width - 96 - GAP * (n - 1)) / n / CARD.width, Math.max(0.7, (height - 230) / CARD.height)) : 0.88
  const w = CARD.width * scale
  const h = CARD.height * scale
  const fit = Math.max(1, Math.floor((width - 64 + GAP) / (w + GAP)))
  const rows = Math.ceil(n / fit)
  // 마지막 줄에 한두 장만 남지 않게 줄마다 고르게 나눕니다.
  const cols = rows <= 3 ? Math.ceil(n / rows) : fit
  const all = rows * h + (rows - 1) * GAP
  const top = Math.max(HEAD, (height - all) / 2 + 10)
  const spots = Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / cols)
    const inRow = Math.min(cols, n - row * cols)
    return { x: width / 2 + ((i % cols) - (inRow - 1) / 2) * (w + GAP) - w / 2, y: top + row * (h + GAP) }
  })
  return { scale, spots, height: Math.max(height, top + all + FOOT) }
}
