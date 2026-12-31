import { BOX_SIZE, clipText, textWidth } from './cover'
import type { PackTie } from './rules'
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

/** 큰 팩끼리 이어진 정도입니다. 카드팩마다 긋던 선을 하나로 합칩니다. */
export function groupTies(ties: PackTie[], groupOf: ReadonlyMap<string, BigPack>): Map<string, Map<string, number>> {
  const all = new Map<string, Map<string, number>>()
  const add = (a: string, b: string, count: number) => {
    const mine = all.get(a) ?? new Map<string, number>()
    all.set(a, mine.set(b, (mine.get(b) ?? 0) + count))
  }
  for (const { a, b, count } of ties) {
    const from = groupOf.get(a)!.id
    const to = groupOf.get(b)!.id
    if (from === to) continue
    add(from, to, count)
    add(to, from, count)
  }
  return all
}
