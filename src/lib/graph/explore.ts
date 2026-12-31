import type { Doc, DocLink } from '@/lib/documents/types'

/*
 * 문서가 많아도 읽을 수 있게, 한 팩이나 한 문서에서 시작해 조금씩 펼치는 그래프의 규칙입니다. (GR-01~03)
 * 상태를 바꾸지 않고 새로 만들어 돌려줍니다.
 */

/** 한 화면에 그리는 점과 선의 최대 수 */
export const MAX_POINTS = 60
export const MAX_LINES = 150
/** 접은 묶음은 팩마다 여섯과 나머지 하나까지이고, 문서는 그만큼 뺀 수까지 보입니다. */
const MAX_BUNDLES = 6
const MAX_DOCS = MAX_POINTS - MAX_BUNDLES - 1
const FIRST = 24
/** 팩에서 시작할 때 이웃까지 이 수를 넘지 않으면 모두 펼칩니다. */
const FEW = 16
const MORE = 12

/** 이어진 문서가 이보다 적은 보관함에서는 이 수를 가장 많은 것으로 봅니다. */
const FULL_DEGREE = 7

export type Start = { doc: string } | { tag: string }

interface Step {
  /** 가운데에 둔 문서 */
  center: string | null
  /** 펼친 문서 → 어느 문서에서 펼쳤는지. 펼친 순서입니다. */
  shown: ReadonlyMap<string, string | null>
}

export interface Explore extends Step {
  from: Start
  /** 한 단계 뒤로 갈 자리 */
  trail: Step[]
}

export interface GraphIndex {
  docs: ReadonlyMap<string, Doc>
  packs: ReadonlyMap<string, Doc[]>
  /** 이어진 문서를 많이 겹치는 순서로 */
  near: (id: string) => { id: string; shared: number }[]
  degree: (id: string) => number
  /** 이 보관함에서 이어진 문서가 많은 정도. 0부터 1까지입니다. (OP-04) */
  weight: (id: string) => number
  shared: (a: string, b: string) => number
  /** 대표 팩. 없으면 빈 글자입니다. */
  home: (id: string) => string
}

export function createIndex(
  docs: Doc[],
  links: DocLink[],
  packs: ReadonlyMap<string, Doc[]>,
  homes: ReadonlyMap<string, { name: string }>,
): GraphIndex {
  const order = new Map(docs.map((d, i) => [d.id, i]))
  const around = new Map<string, Map<string, number>>()
  const add = (a: string, b: string, n: number) => {
    const mine = around.get(a)
    if (mine) mine.set(b, n)
    else around.set(a, new Map([[b, n]]))
  }
  for (const { source, target, shared } of links) {
    add(source, target, shared.length)
    add(target, source, shared.length)
  }
  const home = (id: string) => homes.get(id)?.name ?? ''
  const degree = (id: string) => around.get(id)?.size ?? 0
  // 유난히 많이 이어진 몇 개 때문에 나머지가 모두 작아지지 않게 상위 5%의 수를 기준으로 삼습니다.
  const degrees = docs.map((d) => degree(d.id)).sort((a, b) => a - b)
  const most = Math.max(FULL_DEGREE, degrees[Math.floor(degrees.length * 0.95)] ?? 0)
  const sorted = new Map<string, { id: string; shared: number }[]>()
  return {
    docs: new Map(docs.map((d) => [d.id, d])),
    packs,
    home,
    degree,
    weight: (id) => Math.min(1, degree(id) / most),
    shared: (a, b) => around.get(a)?.get(b) ?? 0,
    near(id) {
      let list = sorted.get(id)
      if (!list) {
        const same = (other: string) => Number(home(other) === home(id))
        list = [...(around.get(id) ?? [])]
          .map(([other, shared]) => ({ id: other, shared }))
          .sort((a, b) => b.shared - a.shared || same(b.id) - same(a.id) || order.get(a.id)! - order.get(b.id)!)
        sorted.set(id, list)
      }
      return list
    },
  }
}

/** 상한을 넘으면 먼저 펼친 것부터 접습니다. 가운데 문서와 가까운 문서는 나중에 접습니다. */
function add(index: GraphIndex, now: Step, list: string[], most: number, via: string | null): Step['shown'] {
  const shown = new Map(now.shown)
  const fresh = new Set<string>()
  for (const id of list) {
    if (fresh.size >= most) break
    if (shown.has(id)) continue
    shown.set(id, via)
    fresh.add(id)
  }
  const { center } = now
  for (const keepClose of [true, false]) {
    for (const id of [...shown.keys()]) {
      if (shown.size <= MAX_DOCS) return shown
      if (id === center || fresh.has(id) || (keepClose && center !== null && index.shared(center, id) > 1)) continue
      shown.delete(id)
    }
  }
  return shown
}

export function startAt(index: GraphIndex, from: Start): Explore {
  if ('doc' in from) {
    const step: Step = { center: from.doc, shown: new Map([[from.doc, null]]) }
    return { ...step, shown: add(index, step, index.near(from.doc).map((n) => n.id), FIRST, from.doc), from, trail: [] }
  }
  const own = (id: string) => Number(index.home(id) === from.tag)
  const list = (index.packs.get(from.tag) ?? []).map((d) => d.id)
  list.sort((a, b) => own(b) - own(a) || index.degree(b) - index.degree(a))
  const now: Explore = { center: null, shown: add(index, { center: null, shown: new Map() }, list, FIRST, null), from, trail: [] }
  // 이웃까지 모두 펼쳐도 몇 개뿐이면 접어 두지 않습니다.
  const around = new Set(bundlesOf(index, now).flatMap((b) => b.docs))
  if (now.shown.size + around.size > FEW) return now
  return { ...now, shown: new Map([...now.shown, ...[...around].map((id): [string, null] => [id, null])]) }
}

const step = ({ center, shown, trail }: Explore) => [...trail, { center, shown }]

/** 문서를 가운데로 옮기고 이어진 문서를 더 펼칩니다. */
export function moveTo(index: GraphIndex, now: Explore, id: string): Explore {
  const next: Step = { center: id, shown: new Map([...now.shown, [id, now.shown.get(id) ?? now.center]]) }
  return { ...now, ...next, shown: add(index, next, index.near(id).map((n) => n.id), MORE, id), trail: step(now) }
}

/** 접어 둔 묶음을 펼칩니다. */
export const unfold = (index: GraphIndex, now: Explore, ids: string[]): Explore => ({
  ...now,
  shown: add(index, now, ids, MORE, now.center),
  trail: step(now),
})

export function goBack(now: Explore): Explore {
  const last = now.trail.at(-1)
  return last ? { ...now, ...last, trail: now.trail.slice(0, -1) } : now
}

/** 문서를 지우거나 태그를 고쳐 사라진 것을 뺍니다. 시작한 곳이 사라졌으면 null입니다. */
export function prune(index: GraphIndex, now: Explore): Explore | null {
  const { from } = now
  if ('doc' in from ? !index.docs.has(from.doc) : !index.packs.has(from.tag)) return null
  const alive = ({ center, shown }: Step) => (center === null || index.docs.has(center)) && [...shown.keys()].some((id) => index.docs.has(id))
  if (!alive(now)) return startAt(index, from)
  if ([now, ...now.trail].every((s) => [...s.shown.keys()].every((id) => index.docs.has(id)))) return now
  const clean = ({ center, shown }: Step): Step => ({ center, shown: new Map([...shown].filter(([id]) => index.docs.has(id))) })
  return { from, ...clean(now), trail: now.trail.filter(alive).map(clean) }
}

export interface Bundle {
  /** 팩 이름. 나머지를 모은 묶음이면 null입니다. */
  tag: string | null
  docs: string[]
}

/** 아직 펼치지 않은 문서를 팩마다 묶습니다. */
export function bundlesOf(index: GraphIndex, now: Explore): Bundle[] {
  const found = new Map<string, string[]>()
  const put = (tag: string, id: string) => {
    if (now.shown.has(id)) return
    const list = found.get(tag)
    if (list) list.push(id)
    else found.set(tag, [id])
  }
  if (now.center !== null) {
    for (const { id } of index.near(now.center)) put(index.home(id), id)
  } else if ('tag' in now.from) {
    const { tag } = now.from
    const mine = index.packs.get(tag) ?? []
    for (const doc of mine) put(tag, doc.id)
    // 이 팩과 문서를 가장 많이 나눈 팩 여섯 개
    const together = new Map<string, number>()
    for (const doc of mine) {
      for (const { name } of doc.tags) {
        if (name !== tag && index.packs.has(name)) together.set(name, (together.get(name) ?? 0) + 1)
      }
    }
    for (const [name] of [...together].sort((a, b) => b[1] - a[1]).slice(0, MAX_BUNDLES)) {
      for (const doc of index.packs.get(name)!) if (index.home(doc.id) === name) put(name, doc.id)
    }
  }
  const all = [...found].map(([tag, docs]): Bundle => ({ tag, docs })).sort((a, b) => b.docs.length - a.docs.length)
  const rest = all.slice(MAX_BUNDLES).flatMap((b) => b.docs)
  return rest.length > 0 ? [...all.slice(0, MAX_BUNDLES), { tag: null, docs: rest }] : all
}

export interface Line {
  a: string
  b: string
  shared: number
  /** 가운데 문서의 선 */
  mine: boolean
  /** 접은 묶음으로 가는 선 */
  dashed: boolean
}

export const docNode = (id: string) => `d:${id}`
export const bundleNode = (tag: string | null) => (tag === null ? 'rest' : `t:${tag}`)

/** 가운데 문서의 선과, 문서마다 가장 많이 겹치는 선 몇 개만 고릅니다. */
export function linesOf(index: GraphIndex, now: Explore, bundles: Bundle[]): Line[] {
  const ids = [...now.shown.keys()]
  const all: Line[] = []
  ids.forEach((a, i) => {
    for (const b of ids.slice(i + 1)) {
      const shared = index.shared(a, b)
      if (shared) all.push({ a: docNode(a), b: docNode(b), shared, mine: a === now.center || b === now.center, dashed: false })
    }
  })
  all.sort((x, y) => Number(y.mine) - Number(x.mine) || y.shared - x.shared)
  const used = new Map<string, number>()
  const kept = all.filter((line) => {
    const a = used.get(line.a) ?? 0
    const b = used.get(line.b) ?? 0
    if (!line.mine && a >= 3 && (b >= 3 || a >= 6)) return false
    used.set(line.a, a + 1)
    used.set(line.b, b + 1)
    return true
  })
  const { center } = now
  const folded = center === null ? [] : bundles.map((b): Line => ({ a: docNode(center), b: bundleNode(b.tag), shared: 1, mine: true, dashed: true }))
  return [...kept.slice(0, MAX_LINES - folded.length), ...folded]
}
