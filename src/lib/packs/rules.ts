import type { Doc, DocLink, Tag } from '@/lib/documents/types'
import { placeCovers } from './cover'
import { boxesOf, type PackBox } from './shelf'
import type { BigPack, Home, TagGroup, Tier } from './types'

/*
 * 카드팩, 큰 팩, 대표 팩, 카드 등급의 계산 규칙입니다. AI를 부르지 않습니다.
 * 기준은 docs/new_design의 디자인 명세서 9장입니다.
 */

/** 이만큼 좋아질 때만 큰 팩을 다시 묶습니다. 문서를 넣을 때마다 묶음이 바뀌지 않게 합니다. */
export const REGROUP_GAIN = 0.05
/** 홀로, 금, 은의 비율. 나머지는 동입니다. */
export const TIER_SHARE = [0.05, 0.15, 0.3]
/** 문서가 이보다 적으면 홀로가 없습니다. */
const MIN_DOCS_FOR_HOLO = 8
/** 대표 팩을 정할 때 문서마다 앞부분만 봅니다. */
export const HOME_TEXT = 10_000
/** 팩마다 최근 문서 몇 개까지 견줄지 */
export const HOME_COMPARE = 30

const EPSILON = 1e-9
const MIN_PACK = 2

type Tagged = Pick<Doc, 'tags'>

/** 태그 이름 → 그 태그가 붙은 문서. 문서가 2개 이상인 태그만 팩이 됩니다. (CP-01) */
export function cardPacks<T extends Tagged>(docs: T[]): Map<string, T[]> {
  const all = new Map<string, T[]>()
  for (const doc of docs) {
    for (const { name } of doc.tags) {
      const list = all.get(name)
      if (list) list.push(doc)
      else all.set(name, [doc])
    }
  }
  return new Map([...all].filter(([, list]) => list.length >= MIN_PACK))
}

/** 한 문서에 함께 붙은 카드팩 태그의 짝. links.get('통계')?.get('실험설계') === 2 */
export function tagLinks(docs: Tagged[], packs: ReadonlyMap<string, unknown> = cardPacks(docs)) {
  const links = new Map<string, Map<string, number>>([...packs.keys()].map((name) => [name, new Map()]))
  for (const doc of docs) {
    const mine = packTags(doc, packs)
    for (const a of mine) for (const b of mine) if (a !== b) links.get(a)!.set(b, (links.get(a)!.get(b) ?? 0) + 1)
  }
  return links
}

const packTags = (doc: Tagged, packs: ReadonlyMap<string, unknown>) =>
  doc.tags.map((t) => t.name).filter((name) => packs.has(name))

/** 큰 팩을 정합니다. 묶음의 좋고 나쁨은 모듈러리티로 잽니다. (CP-02) */
export function bigPacks(docs: Tagged[], saved: TagGroup[], newId: () => string): TagGroup[] {
  const links = tagLinks(docs)
  const tags = [...links.keys()]
  const index = new Map(tags.map((name, i) => [name, i]))
  const degree = tags.map((name) => [...links.get(name)!.values()].reduce((sum, n) => sum + n, 0))
  const total = Math.max(1, degree.reduce((sum, n) => sum + n, 0))

  const degreeOf = (names: string[]) => names.reduce((sum, name) => sum + degree[index.get(name)!], 0)
  const between = (a: string[], b: string[]) => {
    const other = new Set(b)
    let sum = 0
    for (const name of a) for (const [to, n] of links.get(name)!) if (other.has(to)) sum += n
    return sum
  }
  /** 두 묶음을 합쳤을 때 좋아지는 정도 */
  const gain = (linked: number, degreeA: number, degreeB: number) =>
    2 * (linked / total - (degreeA * degreeB) / total ** 2)
  const score = (groups: { tags: string[] }[]) =>
    groups.reduce((sum, g) => sum + between(g.tags, g.tags) / total - (degreeOf(g.tags) / total) ** 2, 0)

  // 1. 저장된 묶음은 그대로 두고, 새 태그만 가장 어울리는 곳에 넣습니다.
  const alive = (group: TagGroup) => group.tags.filter((name) => links.has(name))
  const kept = saved.map((g) => ({ ...g, tags: alive(g) })).filter((g) => g.tags.length > 0)
  const placed = new Set(kept.flatMap((g) => g.tags))
  for (const name of tags) {
    if (placed.has(name)) continue
    let best: { group: TagGroup; value: number } | null = null
    for (const group of kept) {
      const value = gain(between([name], group.tags), degreeOf([name]), degreeOf(group.tags))
      if (value > EPSILON && (!best || value > best.value)) best = { group, value }
    }
    if (best) best.group.tags.push(name)
    else kept.push({ id: newId(), tags: [name], locked: false })
  }

  // 2. 처음부터 다시 묶어 봅니다. 직접 고친 묶음은 쪼개거나 서로 합치지 않습니다.
  const fresh: { tags: string[]; lock?: TagGroup }[] = saved
    .filter((g) => g.locked && alive(g).length > 0)
    .map((g) => ({ tags: alive(g), lock: g }))
  const inLocked = new Set(fresh.flatMap((g) => g.tags))
  for (const name of tags) if (!inLocked.has(name)) fresh.push({ tags: [name] })
  mergeGroups(fresh, between, degreeOf, gain)

  // 3. 뚜렷하게 나아질 때만 바꿉니다. 가장 많이 겹치는 묶음이 번호(이름과 색)를 물려받습니다.
  if (saved.length > 0 && score(fresh) - score(kept) <= REGROUP_GAIN) return kept
  const overlap = (group: (typeof fresh)[number], old: TagGroup) => {
    if (group.lock) return group.lock.id === old.id ? Infinity : 0
    return group.tags.filter((name) => old.tags.includes(name)).length
  }
  const pairs = fresh
    .flatMap((group, i) => saved.map((old) => ({ i, old, n: overlap(group, old) })))
    .filter((pair) => pair.n > 0)
    .sort((a, b) => b.n - a.n)
  const heirs = new Map<number, TagGroup>()
  const taken = new Set<string>()
  for (const { i, old } of pairs) {
    if (heirs.has(i) || taken.has(old.id)) continue
    heirs.set(i, old)
    taken.add(old.id)
  }
  return fresh.map((group, i) => ({
    id: heirs.get(i)?.id ?? newId(),
    tags: group.tags,
    locked: heirs.get(i)?.locked ?? false,
  }))
}

/** 합쳐서 가장 좋아지는 두 묶음을 더 좋아지지 않을 때까지 합칩니다. 태그가 많아도 느려지지 않게 표로 셉니다. */
function mergeGroups(
  groups: { tags: string[]; lock?: TagGroup }[],
  between: (a: string[], b: string[]) => number,
  degreeOf: (names: string[]) => number,
  gain: (linked: number, degreeA: number, degreeB: number) => number,
) {
  const degrees = groups.map((g) => degreeOf(g.tags))
  const linked = groups.map((a) => groups.map((b) => (a === b ? 0 : between(a.tags, b.tags))))
  for (;;) {
    let best: { value: number; i: number; j: number } | null = null
    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        if (linked[i][j] === 0 || (groups[i].lock && groups[j].lock)) continue
        const value = gain(linked[i][j], degrees[i], degrees[j])
        if (value > EPSILON && (!best || value > best.value + EPSILON)) best = { value, i, j }
      }
    }
    if (!best) return
    const { i, j } = best
    groups[i].tags.push(...groups[j].tags)
    groups[i].lock ??= groups[j].lock
    degrees[i] += degrees[j]
    for (let k = 0; k < groups.length; k++) {
      if (k === i || k === j) continue
      linked[i][k] += linked[j][k]
      linked[k][i] = linked[i][k]
    }
    groups.splice(j, 1)
    degrees.splice(j, 1)
    linked.splice(j, 1)
    for (const row of linked) row.splice(j, 1)
  }
}

/** 대표 팩을 정하는 데 필요한 글입니다. text는 앞부분만 있으면 됩니다. */
export interface HomeSource {
  id: string
  title: string
  tags: Tag[]
  text: string
}

/** 한글과 영문을 두 글자씩 자릅니다. "실험설계" → 실험, 험설, 설계 */
function countBigrams(text: string): Map<string, number> {
  const counts = new Map<string, number>()
  for (const word of text.replace(/[^가-힣a-zA-Z0-9]+/g, ' ').split(' ')) {
    for (let i = 0; i < word.length - 1; i++) {
      const pair = word.slice(i, i + 2)
      counts.set(pair, (counts.get(pair) ?? 0) + 1)
    }
  }
  return counts
}

const headOf = (doc: HomeSource) => doc.text.slice(0, HOME_TEXT)

/** 글에 팩 이름이 두 번째보다 두 배 넘게 나오면 그 팩입니다. 제목에 있으면 세 번으로 칩니다. */
export function saidHome(doc: HomeSource, mine: string[]): Home | null {
  const body = headOf(doc)
  const said = mine
    .map((name) => ({ name, n: (doc.title.includes(name) ? 3 : 0) + body.split(name).length - 1 }))
    .sort((a, b) => b.n - a.n)
  return said[0].n > 2 * said[1].n ? { name: said[0].name, why: 'said' } : null
}

/** 여러 문서의 대표 팩을 차례로 정할 때 글을 다시 세지 않도록 기억합니다. */
export function createHomeFinder(packs: ReadonlyMap<string, HomeSource[]>) {
  const counted = new Map<string, Map<string, number>>()
  const bigramsOf = (doc: HomeSource) => {
    let counts = counted.get(doc.id)
    if (!counts) {
      // 제목은 세 번 넣어 더 무겁게 봅니다.
      counts = countBigrams(`${doc.title} ${doc.title} ${doc.title} ${headOf(doc)}`)
      counted.set(doc.id, counts)
    }
    return counts
  }

  /** 대표 팩입니다. packs의 문서는 최근에 넣은 순서여야 합니다. (CP-04) */
  return function homePack(doc: HomeSource): Home | null {
    const mine = packTags(doc, packs)
    if (mine.length === 0) return null
    if (mine.length === 1) return { name: mine[0], why: 'one' }

    const said = saidHome(doc, mine)
    if (said) return said

    // 글이 가장 비슷한 문서가 모인 팩입니다. (두 글자 단위 TF-IDF, 코사인 평균)
    const near = mine.map((name) => ({ name, docs: comparedDocs(doc, packs.get(name)!) }))
    const corpus = [...new Map([doc, ...near.flatMap((n) => n.docs)].map((d) => [d.id, d])).values()]
    const frequency = new Map<string, number>()
    for (const d of corpus) for (const pair of bigramsOf(d).keys()) frequency.set(pair, (frequency.get(pair) ?? 0) + 1)
    const vectorOf = (d: HomeSource) => {
      const vector = new Map<string, number>()
      let squares = 0
      for (const [pair, n] of bigramsOf(d)) {
        const weight = (1 + Math.log(n)) * Math.log((corpus.length + 1) / frequency.get(pair)!)
        vector.set(pair, weight)
        squares += weight * weight
      }
      return { vector, size: Math.sqrt(squares) || 1 }
    }
    const me = vectorOf(doc)
    const similar = new Map<string, number>()
    for (const other of corpus) {
      if (other.id === doc.id) continue
      const { vector, size } = vectorOf(other)
      let dot = 0
      for (const [pair, weight] of me.vector) dot += weight * (vector.get(pair) ?? 0)
      similar.set(other.id, dot / me.size / size)
    }
    const ranked = near
      .map(({ name, docs }) => ({
        name,
        value: docs.reduce((sum, d) => sum + similar.get(d.id)!, 0) / docs.length,
      }))
      .sort((a, b) => b.value - a.value)
    return { name: ranked[0].name, why: 'near' }
  }
}

/** 대표 팩을 정할 때 견줄 문서입니다. */
export const comparedDocs = <T extends { id: string }>(doc: { id: string }, pack: T[]): T[] =>
  pack.filter((d) => d.id !== doc.id).slice(0, HOME_COMPARE)

/**
 * 대표 팩을 새로 정해야 하는지 봅니다. 다른 문서가 늘었다고 다시 정하면 카드 색이 저절로 바뀌므로,
 * 그 문서를 넣거나 태그를 고쳤을 때(changed)와 지금 값이 맞지 않을 때만 정합니다.
 */
export function needsHome(doc: Tagged & Pick<Doc, 'home'>, packs: ReadonlyMap<string, unknown>, changed: boolean) {
  const { home } = doc
  // 직접 고른 값은 그 태그를 지울 때까지 지킵니다.
  if (home?.why === 'manual' && doc.tags.some((t) => t.name === home.name)) return false
  const mine = packTags(doc, packs)
  if (!home || !mine.includes(home.name)) return mine.length > 0 || Boolean(home)
  // 팩이 하나뿐이어서 정한 값은 고른 것이 아니므로, 팩이 늘면 견줘 봅니다.
  return mine.length > 1 && (changed || home.why === 'one')
}

/** 핵심 점수: 다른 문서와 겹치는 태그 수를 모두 더한 값입니다. */
export function coreScores(docs: Pick<Doc, 'id'>[], links: DocLink[]): Map<string, number> {
  const scores = new Map(docs.map((d) => [d.id, 0]))
  for (const { source, target, shared } of links) {
    scores.set(source, (scores.get(source) ?? 0) + shared.length)
    scores.set(target, (scores.get(target) ?? 0) + shared.length)
  }
  return scores
}

/** 카드 등급입니다. 점수가 같은 문서가 남은 자리보다 많으면 모두 아래 등급으로 내립니다. (CP-05) */
export function tiers(scores: ReadonlyMap<string, number>): Map<string, Tier> {
  const n = scores.size
  const seats = TIER_SHARE.map((share, i) =>
    i === 0 && n < MIN_DOCS_FOR_HOLO ? 0 : Math.max(1, Math.round(n * share)),
  )
  const byScore = new Map<number, string[]>()
  for (const [id, score] of scores) byScore.set(score, [...(byScore.get(score) ?? []), id])
  const result = new Map<string, Tier>()
  let tier = 0
  for (const score of [...byScore.keys()].sort((a, b) => b - a)) {
    const same = byScore.get(score)!
    if (score === 0) {
      for (const id of same) result.set(id, 4)
      continue
    }
    while (tier < 3 && same.length > seats[tier]) tier++
    for (const id of same) result.set(id, tier as Tier)
    if (tier < 3) seats[tier] -= same.length
  }
  return result
}

export interface PackTie {
  a: string
  b: string
  /** 두 팩에 함께 든 문서 수 */
  count: number
}

export interface PackModel {
  /** 카드팩 이름 → 든 문서. 큰 팩에 든 것만 있습니다. */
  packs: Map<string, Doc[]>
  groups: BigPack[]
  groupOf: Map<string, BigPack>
  /** 진열대에 놓을 순서 */
  boxes: PackBox[]
  /** 문서 번호 → 화면에 쓸 대표 팩. 팩에 없는 문서는 없습니다. */
  homes: Map<string, Home>
  ties: PackTie[]
  loose: Doc[]
}

/** 화면에 그릴 모양으로 모읍니다. 새 태그는 큰 팩이 정해진 뒤에 팩으로 나타납니다. */
export function buildPackModel(docs: Doc[], saved: BigPack[]): PackModel {
  const all = cardPacks(docs)
  const size = (name: string) => all.get(name)!.length
  const groups = saved
    // 문서가 많은 카드팩이 큰 팩의 이름에서 앞에 옵니다.
    .map((g) => ({ ...g, tags: g.tags.filter((name) => all.has(name)).sort((a, b) => size(b) - size(a)) }))
    .filter((g) => g.tags.length > 0)
    // 저장하기 전이라 표지가 없는 카드팩도 빠뜨리지 않습니다.
    .map((g) => ({ ...g, covers: placeCovers(g.tags, g.covers) }))
  const groupOf = new Map(groups.flatMap((g) => g.tags.map((name) => [name, g] as const)))
  const packs = new Map([...all].filter(([name]) => groupOf.has(name)))

  const homes = new Map<string, Home>()
  const loose: Doc[] = []
  for (const doc of docs) {
    const mine = packTags(doc, packs)
    if (mine.length === 0) loose.push(doc)
    else homes.set(doc.id, doc.home && mine.includes(doc.home.name) ? doc.home : { name: mine[0], why: 'one' })
  }

  const ties: PackTie[] = []
  const links = tagLinks(docs, packs)
  const names = [...links.keys()]
  names.forEach((a, i) => {
    for (const b of names.slice(i + 1)) {
      const count = links.get(a)!.get(b)
      if (count) ties.push({ a, b, count })
    }
  })
  return { packs, groups, groupOf, boxes: boxesOf(groups), homes, ties, loose }
}
