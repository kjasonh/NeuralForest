import { BOX_SIZE, clipText, textWidth } from './cover'
import type { BigPack } from './types'

/* 카드팩을 꽂아 두는 진열 상자입니다. 큰 팩 하나가 상자 하나이고, 카드팩이 12개를 넘으면 번호를 붙여 나눕니다. */

export interface PackBox {
  /** 큰 팩 번호와 상자 번호 */
  id: string
  group: BigPack
  /** 1부터 */
  no: number
  of: number
  /** 꽂힌 순서 */
  tags: string[]
}

export function boxesOf(groups: BigPack[]): PackBox[] {
  return groups.flatMap((group) => {
    const rows = new Map<number, string[]>()
    for (const { tag, slot } of [...group.covers].sort((a, b) => a.slot - b.slot)) {
      const at = Math.floor(slot / BOX_SIZE)
      rows.set(at, [...(rows.get(at) ?? []), tag])
    }
    return [...rows.values()].map((tags, i) => ({ id: `${group.id}:${i + 1}`, group, no: i + 1, of: rows.size, tags }))
  })
}

/** 상자에 적을 이름입니다. 직접 짓지 않았으면 문서가 많은 카드팩 두 개로 적습니다. */
export function boxName(box: Pick<PackBox, 'group' | 'tags'>, size: (tag: string) => number, width = Infinity): string {
  if (box.group.name) return box.group.name
  const tags = [...box.tags].sort((a, b) => size(b) - size(a))
  const rest = (count: number) => (tags.length > count ? ` 외 ${tags.length - count}` : '')
  const two = tags.slice(0, 2).join(' · ') + rest(2)
  if (textWidth(two) <= width) return two
  // 이름 하나도 길면 이름만 줄이고 "외 N"은 남깁니다.
  return clipText(tags[0], width - textWidth(rest(1)), 1) + rest(1)
}

/** 큰 팩끼리 함께 든 문서 수입니다. 카드팩 여러 개에 든 문서도 한 번만 셉니다. */
export function groupTies(
  packs: ReadonlyMap<string, readonly { id: string }[]>,
  groupOf: ReadonlyMap<string, BigPack>,
): Map<string, Map<string, number>> {
  const groupsOf = new Map<string, Set<string>>()
  for (const [tag, docs] of packs) {
    const group = groupOf.get(tag)!.id
    for (const { id } of docs) {
      const mine = groupsOf.get(id)
      if (mine) mine.add(group)
      else groupsOf.set(id, new Set([group]))
    }
  }
  const ties = new Map<string, Map<string, number>>()
  for (const groups of groupsOf.values()) {
    for (const a of groups) {
      for (const b of groups) {
        if (a === b) continue
        const mine = ties.get(a) ?? new Map<string, number>()
        ties.set(a, mine.set(b, (mine.get(b) ?? 0) + 1))
      }
    }
  }
  return ties
}

/** 겹치는 문서가 적어도 이만큼은 되어야 별을 붙입니다. */
const MIN_SHARED = 5
/** 큰 팩 평균의 몇 배부터 별을 붙일지 */
const STAR_FROM = 1.25
/** 별이 하나 늘 때마다 필요한 배수 */
const STAR_STEP = 1.5
const MAX_STARS = 3

/**
 * 큰 팩마다 붙일 별의 수입니다. 별이 없는 큰 팩은 넣지 않습니다.
 * 문서가 늘면 겹치는 문서도 함께 늘기 때문에, 정해진 수가 아니라 평균과 견줍니다.
 */
export function starsOf(ties: ReadonlyMap<string, ReadonlyMap<string, number>>, groups: number): Map<string, number> {
  const totals = [...ties].map(([id, mine]) => [id, [...mine.values()].reduce((sum, count) => sum + count, 0)] as const)
  const from = Math.max(MIN_SHARED, (totals.reduce((sum, [, total]) => sum + total, 0) / groups) * STAR_FROM)
  return new Map(
    totals
      .filter(([, total]) => total >= from)
      .map(([id, total]) => [id, Math.min(MAX_STARS, 1 + Math.floor(Math.log(total / from) / Math.log(STAR_STEP) + 1e-9))]),
  )
}
