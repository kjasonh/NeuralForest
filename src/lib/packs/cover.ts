import type { Cover } from './types'

/*
 * 카드팩 표지의 나무와 자리, 이름의 배치입니다. (docs/NeuralForest_pack_design)
 * 나무는 public/pack-trees.svg에 미리 그려 둔 100그루에서 고르고, 앱에서 새로 그리지 않습니다.
 */

/** 진열 상자 하나에 꽂는 카드팩의 수. 넘으면 다음 번호의 상자로 이어집니다. */
export const BOX_SIZE = 12

const KINDS = ['round', 'tall', 'wide', 'fan'] as const
/** 종류마다 모양 다섯과, 같은 모양을 좌우로 뒤집은 다섯입니다. */
const LOOKS = 10
export const TREES = KINDS.length * LOOKS

/** 문서 수 → 자란 단계 1~5 */
export const treeStage = (docs: number) => (docs < 4 ? 1 : docs < 8 ? 2 : docs < 15 ? 3 : docs < 26 ? 4 : 5)

export function treeArt(tree: number, docs: number): { id: string; flipped: boolean; hill: number } {
  const look = tree % LOOKS
  return {
    id: `tree-${KINDS[Math.floor(tree / LOOKS)]}-${(look % 5) + 1}-${treeStage(docs)}`,
    flipped: look >= 5,
    hill: (look % 3) * 1.6,
  }
}

const hash = (name: string) => [...name].reduce((sum, c) => (sum * 31 + c.codePointAt(0)!) % 9973, 7)

/** 같은 상자에서 가장 덜 쓴 종류와 모양을 고릅니다. 같으면 이름마다 다른 곳에서 찾기 시작합니다. */
export function pickTree(used: number[], name: string): number {
  const start = hash(name) % TREES
  const kindOf = (tree: number) => Math.floor(tree / LOOKS)
  const cost = (tree: number) =>
    used.reduce(
      (sum, other) =>
        sum + (other === tree ? 1000 : 0) + (kindOf(other) === kindOf(tree) ? (other % 5 === tree % 5 ? 120 : 20) : 0),
      0,
    )
  let best = start
  for (let step = 1; step < TREES; step++) {
    const tree = (start + step) % TREES
    if (cost(tree) < cost(best)) best = tree
  }
  return best
}

/**
 * 큰 팩에 든 카드팩의 자리와 나무를 정합니다. 이미 꽂힌 카드팩은 옮기지 않고, 새 카드팩은 빈자리에 꽂습니다.
 * 나무는 한번 정하면 다른 큰 팩에서 온 것(moved)도 바꾸지 않습니다.
 */
export function placeCovers(tags: string[], saved: Cover[], moved: ReadonlyMap<string, number> = new Map()): Cover[] {
  const here = new Set(tags)
  const bySlot = new Map<number, Cover>()
  for (const cover of saved) if (here.has(cover.tag) && !bySlot.has(cover.slot)) bySlot.set(cover.slot, cover)
  const placed = new Set([...bySlot.values()].map((c) => c.tag))
  let slot = 0
  for (const tag of tags) {
    if (placed.has(tag)) continue
    while (bySlot.has(slot)) slot++
    const box = Math.floor(slot / BOX_SIZE)
    const mates = [...bySlot.values()].filter((c) => Math.floor(c.slot / BOX_SIZE) === box).map((c) => c.tree)
    const tree = saved.find((c) => c.tag === tag)?.tree ?? moved.get(tag) ?? pickTree(mates, tag)
    bySlot.set(slot, { tag, slot, tree })
  }
  return [...bySlot.values()].sort((a, b) => a.slot - b.slot)
}

/** 글자 폭의 어림값(글자 크기를 1로 볼 때) */
export const textWidth = (text: string) =>
  [...text].reduce(
    (sum, c) =>
      sum + (c === ' ' ? 0.28 : c.charCodeAt(0) > 255 ? 0.94 : /[MWmw@%]/.test(c) ? 0.92 : /[A-Z0-9]/.test(c) ? 0.65 : /[.,:;!|'()[\]ijl]/.test(c) ? 0.33 : 0.57),
    0,
  )

/** 폭을 넘으면 말줄임표로 줄입니다. */
export function clipText(text: string, width: number, size: number): string {
  if (textWidth(text) * size <= width) return text
  let kept = ''
  for (const c of text) {
    if (textWidth(`${kept}${c}…`) * size > width) break
    kept += c
  }
  return `${kept.trimEnd()}…`
}

const NAME_WIDTH = 62
const SMALLEST = 8
/** 영어 낱말은 가운데를 자르면 읽기 어려워 조금 더 줄입니다. */
const SMALLEST_LATIN = 7

/** 표지에 적을 이름의 크기와 줄입니다. 낱말은 되도록 자르지 않습니다. */
export function layoutName(name: string): { size: number; lines: string[] } {
  const fits = (lines: string[]) => NAME_WIDTH / Math.max(...lines.map(textWidth))
  const words = name.split(' ')
  const one = fits([name])
  if (one >= 10 || (words.length === 1 && one >= (/^[\x20-\x7e]+$/.test(name) ? SMALLEST_LATIN : SMALLEST))) return { size: Math.min(14, one), lines: [name] }

  const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])
  const best = splits.reduce<string[] | null>((a, b) => (a && fits(a) >= fits(b) ? a : b), null)
  if (best && fits(best) >= SMALLEST) return { size: Math.min(11, fits(best)), lines: best }

  const chars = [...name]
  const half = Math.ceil(chars.length / 2)
  const halves = [chars.slice(0, half).join('').trim(), chars.slice(half).join('').trim()]
  const size = Math.max(9, Math.min(11, fits(halves)))
  return { size, lines: halves.map((line) => clipText(line, NAME_WIDTH, size)) }
}
