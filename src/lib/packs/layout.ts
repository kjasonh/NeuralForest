import type { Doc } from '@/lib/documents/types'
import { CARD } from './card'
import type { PackModel } from './rules'

/*
 * 카드팩 보기에서 모든 것이 놓일 자리를 정합니다. (디자인 명세서 5장)
 * 화면을 모르는 순수 함수이고, 움직임은 motion.ts가 맡습니다.
 *
 * 자리의 이름: b:큰 팩의 원, t:큰 팩의 이름, h:카드팩(누르는 자리), p:카드팩의 이름,
 * c:문서|태그(카드. 팩에 없는 문서는 태그가 비어 있습니다), l:태그|태그(선), u:팩에 없는 문서의 글, m:남은 문서 더미
 */

export interface Nav {
  /** 연 큰 팩 */
  big: string | null
  /** 연 카드팩 */
  pack: string | null
  /** 팩에 없는 문서를 모두 펼쳤는지 */
  loose: boolean
}

export const TOP: Nav = { big: null, pack: null, loose: false }

export interface Target {
  /** 가운데의 자리 */
  x: number
  y: number
  s: number
  r: number
  o: number
  z: number
  /** 누를 수 있는지 */
  on: boolean
  /** 빛이 지나가는지 */
  glow?: boolean
  /** 차례로 움직일 때 기다리는 시간(초) */
  wait?: number
  /** 이름이 넘치지 않게 할 폭 */
  room?: number
  /** 좁아서 이름만 적고 문서 수는 뺄지 */
  tight?: boolean
}

export const cardKey = (docId: string, tag: string) => `c:${docId}|${tag}`
export const homeKey = (model: PackModel, docId: string) => cardKey(docId, model.homes.get(docId)?.name ?? '')
/** 태그 이름에도 |가 있을 수 있어 처음 것만 봅니다. 문서 번호에는 없습니다. */
export function splitKey(key: string) {
  const at = key.indexOf('|')
  return { docId: key.slice(2, at), tag: key.slice(at + 1) }
}

/** 문서를 지우거나 태그를 고쳐 사라진 팩을 열어 두지 않게 합니다. */
export function resolveNav(nav: Nav, model: PackModel): Nav {
  const group = nav.pack === null ? undefined : model.groupOf.get(nav.pack)
  if (group) return { big: group.id, pack: nav.pack, loose: false }
  if (nav.big !== null && model.groups.some((g) => g.id === nav.big)) return { big: nav.big, pack: null, loose: false }
  return { ...TOP, loose: nav.loose && model.loose.length > MAX_LOOSE && model.groups.length > 0 }
}

/** 문서를 목록에서 열 때 들어갈 자리입니다. */
export function navTo(model: PackModel, docId: string): Nav {
  const home = model.homes.get(docId)
  if (home) return { big: model.groupOf.get(home.name)!.id, pack: home.name, loose: false }
  return { ...TOP, loose: model.loose.findIndex((d) => d.id === docId) >= MAX_LOOSE - 1 }
}

export const parentOf = (nav: Nav): Nav => (nav.pack !== null ? { ...nav, pack: null } : TOP)
export const isTop = (nav: Nav) => nav.big === null && !nav.loose

const HEAD = 56
const FOOT = 44
const FOOT_WITH_LOOSE = 172
const MIN_ROW = 220
/** 접힌 카드팩에 그리는 카드 수 */
const FOLDED = 7
/** 모든 팩 단계에서 움직이는 카드의 수. 팩이 많으면 팩마다 덜 그려 느려지지 않게 합니다. */
const TOP_CARDS = 100
const LEAST_FOLDED = 3
/** 이보다 많으면 7장과 더미로 줄입니다. */
const MAX_LOOSE = 8
const GAP = 30
const ZOOM = 2.6
/** 이보다 좁으면 카드팩 이름을 작게 쓰고 문서 수를 뺍니다. 큰 팩을 열면 모두 보입니다. */
const NAME_ROOM = 84
const SMALL_NAME = 0.85

const SLOTS: Record<number, [number, number][]> = {
  1: [[0, -0.06]],
  2: [[-0.43, -0.12], [0.43, 0.02]],
  3: [[-0.45, -0.36], [0.45, -0.3], [0, 0.42]],
  4: [[-0.42, -0.4], [0.42, -0.4], [-0.42, 0.34], [0.42, 0.34]],
}
const FILL: Record<number, number> = { 1: 1.05, 2: 0.76, 3: 0.62, 4: 0.56, 5: 0.5, 6: 0.46 }

/** 원 안에서 카드팩이 놓일 자리(반지름을 1로 볼 때)와 카드 높이의 비율입니다. */
function slotsOf(count: number): { slots: [number, number][]; fill: number; room: number } {
  if (SLOTS[count]) return { slots: SLOTS[count], fill: FILL[count], room: 0.84 }
  if (count <= 6) {
    const slots = Array.from({ length: count }, (_, i): [number, number] => {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count
      return [Math.cos(angle) * 0.6, Math.sin(angle) * 0.6]
    })
    return { slots, fill: FILL[count], room: 0.62 }
  }
  // 많으면 원에 들어가는 네모 안에 줄을 맞춰 놓습니다.
  const cols = Math.ceil(Math.sqrt(count))
  const rows = Math.ceil(count / cols)
  const cell = { w: 1.5 / cols, h: 1.4 / rows }
  const slots = Array.from({ length: count }, (_, i): [number, number] => {
    const row = Math.floor(i / cols)
    const inRow = Math.min(cols, count - row * cols)
    return [((i % cols) - (inRow - 1) / 2) * cell.w, (row - (rows - 1) / 2) * cell.h - 0.04]
  })
  return { slots, fill: Math.min(0.46, cell.h * 0.75), room: cell.w }
}

const permutations = <T,>(list: T[]): T[][] =>
  list.length < 2
    ? [list]
    : list.flatMap((item, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [item, ...rest]))

interface Spot {
  x: number
  y: number
  radius: number
}

/** 모든 팩 단계의 자리. 마우스를 올릴 때마다 다시 계산하지 않도록 나눠 둡니다. */
export interface Arrangement {
  width: number
  height: number
  /** 스크롤을 더한 전체 높이 */
  bottom: number
  spots: Map<string, Spot>
  /** 카드팩의 자리 */
  at: Map<string, { x: number; y: number }>
  scales: Map<string, { s: number; room: number }>
  /** 큰 팩마다 왼쪽에 있는 카드팩부터 */
  lines: Map<string, string[]>
}

export function arrange(model: PackModel, width: number, height: number): Arrangement {
  const { groups, packs, ties } = model
  const spots = new Map<string, Spot>()
  const at = new Map<string, { x: number; y: number }>()
  const scales: Arrangement['scales'] = new Map()
  const perRow = width > 1500 ? 4 : 3
  const rows = Math.max(1, Math.ceil(groups.length / perRow))
  const foot = model.loose.length > 0 ? FOOT_WITH_LOOSE : FOOT
  const rowHeight = Math.max(MIN_ROW, (height - HEAD - foot) / rows)
  const bottom = Math.max(height, groups.length > 0 ? HEAD + foot + rows * rowHeight : 0)

  for (let r = 0; r < rows; r++) {
    const row = groups.slice(r * perRow, (r + 1) * perRow)
    if (row.length === 0) continue
    const sizes = row.map((g) => countDocs(model, g.tags))
    const weights = sizes.map((n) => 0.72 + (0.28 * n) / Math.max(...sizes))
    const sum = weights.reduce((a, b) => a + b, 0)
    const radius = Math.min(
      (width - 60 - 40 * (row.length - 1)) / (2 * sum),
      (rowHeight - 74) / 2 / Math.max(...weights),
    )
    const gap = (width - 2 * radius * sum) / (row.length + 1)
    let x = gap
    row.forEach((group, i) => {
      const own = radius * weights[i]
      const sway = row.length > 1 && rowHeight > 300 ? (i % 2 ? 10 : -14) : 0
      spots.set(group.id, { x: x + own, y: HEAD + rowHeight * (r + 0.5) - 20 + sway, radius: own })
      x += 2 * own + gap
    })
  }
  for (const group of groups) {
    const spot = spots.get(group.id)!
    const { slots, fill, room } = slotsOf(group.tags.length)
    group.tags.forEach((tag, i) =>
      at.set(tag, { x: spot.x + slots[i][0] * spot.radius, y: spot.y + slots[i][1] * spot.radius }),
    )
    scales.set(group.id, { s: Math.max(20, fill * spot.radius - 16) / CARD.height, room: room * spot.radius })
  }

  // 선의 길이 합이 가장 짧은 순서로 카드팩의 자리를 고릅니다.
  const movable = groups.filter((g) => g.tags.length > 1 && g.tags.length < 6)
  for (let turn = 0; turn < 2; turn++) {
    for (const { tags } of movable) {
      const mine = ties.filter((t) => tags.includes(t.a) || tags.includes(t.b))
      const places = tags.map((tag) => at.get(tag)!)
      let best: { length: number; order: string[] } | null = null
      const put = (order: string[]) => order.forEach((tag, i) => at.set(tag, places[i]))
      for (const order of permutations(tags)) {
        put(order)
        const length = mine.reduce((sum, { a, b }) => {
          const p = at.get(a)!
          const q = at.get(b)!
          return sum + Math.hypot(p.x - q.x, p.y - q.y)
        }, 0)
        if (!best || length < best.length - 0.5) best = { length, order }
      }
      put(best!.order)
    }
  }
  const lines = new Map(groups.map((g) => [g.id, [...g.tags].sort((a, b) => at.get(a)!.x - at.get(b)!.x)]))
  for (const tag of packs.keys()) if (!at.has(tag)) throw new Error('큰 팩에 들지 않은 카드팩이 있습니다')
  return { width, height, bottom, spots, at, scales, lines }
}

export const countDocs = (model: PackModel, tags: string[]) =>
  new Set(tags.flatMap((tag) => model.packs.get(tag)!.map((d) => d.id))).size

/** 카드팩에 놓을 순서입니다. 대표인 카드가 먼저, 그 안에서는 최근에 넣은 문서가 먼저입니다. */
export function cardsIn(model: PackModel, tag: string, showAll: boolean): Doc[] {
  const docs = model.packs.get(tag) ?? []
  const own = docs.filter((d) => model.homes.get(d.id)?.name === tag)
  return showAll ? [...own, ...docs.filter((d) => model.homes.get(d.id)?.name !== tag)] : own
}

export interface Scene {
  nav: Nav
  /** 마우스나 초점이 있는 자리 */
  hover: string | null
  /** 겹치는 카드 모두 보기 */
  showAll: boolean
  /** 찾는 중이면 맞는 문서 */
  matched: ReadonlySet<string> | null
  docOpen: boolean
  /** 스크롤한 만큼. 보이는 줄과 위아래 한 줄만 그립니다. */
  scrollTop: number
  /** 화면 밖이어도 꼭 그릴 카드 */
  keep: string | null
}

export interface Layout {
  targets: Map<string, Target>
  /** 스크롤할 전체 높이. 스크롤하지 않으면 0입니다. */
  tall: number
}

export function placeAll(model: PackModel, arranged: Arrangement, scene: Scene): Layout {
  const { width: W, height: H, spots, at, scales, lines } = arranged
  const { nav, hover, showAll, matched, docOpen, scrollTop, keep } = scene
  const { big, pack } = nav
  const targets = new Map<string, Target>()
  const put = (key: string, x: number, y: number, s: number, o: number, z: number, more: Partial<Target> = {}) =>
    void targets.set(key, { x, y, s, r: 0, o, z, on: false, ...more })
  let tall = 0
  const top = isTop(nav)

  /** 접힌 카드팩을 부채꼴로 놓습니다. 대표 카드가 위에 옵니다. */
  const fan = (tag: string, x: number, y: number, s: number, o: number, wide: number, tilt: number, z: number, most = FOLDED) => {
    const list = cardsIn(model, tag, showAll).slice(0, most).reverse()
    list.forEach((doc, i) => {
      const from = i - (list.length - 1) / 2
      put(cardKey(doc.id, tag), x + from * wide * s, y + Math.abs(from) ** 1.5 * 6 * s, s, o, z + i, { r: from * tilt })
    })
  }

  /** 카드를 격자로 놓고 아래쪽 끝을 돌려줍니다. */
  const grid = (list: Doc[], tag: string, low: number, titleKey: string, biggest: number) => {
    const n = Math.max(1, list.length)
    const s =
      n <= 4
        ? Math.min(biggest, (W - 96 - GAP * (n - 1)) / n / CARD.width, Math.max(0.7, (H - 330) / CARD.height))
        : 0.94
    const w = CARD.width * s
    const h = CARD.height * s
    const cols = Math.min(n, Math.max(1, Math.floor((W - 64 + GAP) / (w + GAP))))
    const rows = Math.ceil(n / cols)
    const all = rows * h + (rows - 1) * GAP
    const y0 = Math.max(150, (H - low - all) / 2 + 36)
    put(titleKey, W / 2, y0 - 62, 2, 1, 60, { room: W / 2 - 40 })
    let first = -1
    list.forEach((doc, i) => {
      const key = cardKey(doc.id, tag)
      const row = Math.floor(i / cols)
      const y = y0 + row * (h + GAP)
      const near = y + h > scrollTop - h - GAP && y < scrollTop + H + h + GAP
      if (!near && key !== keep) return
      if (near && first < 0) first = i
      const inRow = Math.min(cols, n - row * cols)
      const up = hover === key && !docOpen
      put(key, W / 2 + ((i % cols) - (inRow - 1) / 2) * (w + GAP), y + h / 2 - (up ? 8 : 0), s * (up ? 1.03 : 1), 1, up ? 88 : 60, {
        on: true,
        wait: Math.max(0, i - Math.max(0, first)) * 0.024,
      })
    })
    return { s, y0, end: y0 + all }
  }

  const camera = big === null ? null : spots.get(big)!
  const zoom = camera ? ZOOM : 1
  const perRow = W > 1500 ? 4 : 3
  const rowHeight = Math.max(MIN_ROW, (arranged.bottom - HEAD - FOOT) / Math.max(1, Math.ceil(model.groups.length / perRow)))
  /** 화면에 보이는 줄과 위아래 한 줄의 카드만 만듭니다. */
  const near = (y: number) => y > scrollTop - rowHeight && y < scrollTop + H + rowHeight
  const few = Math.min(FOLDED, Math.max(LEAST_FOLDED, Math.floor(TOP_CARDS / Math.max(1, model.packs.size))))
  const seen = (x: number, y: number) =>
    camera ? { x: W / 2 + (x - camera.x) * ZOOM, y: H / 2 + (y - camera.y) * ZOOM } : { x, y }

  for (const group of model.groups) {
    const spot = spots.get(group.id)!
    if (group.id === big) {
      put(`b:${group.id}`, W / 2, H / 2, (Math.hypot(W, H) * 0.56) / 200, 1, 0)
      put(`t:${group.id}`, W / 2, 62, pack === null ? 1.55 : 1.2, pack === null ? 1 : 0, 8, { room: (W - 80) / 1.55 })
      continue
    }
    const o = top ? 1 : 0
    const { s, room } = scales.get(group.id)!
    const spread = hover === `b:${group.id}` ? 1.5 : 1
    const middle = seen(spot.x, spot.y)
    const under = seen(spot.x, spot.y + spot.radius + 12)
    put(`b:${group.id}`, middle.x, middle.y, (spot.radius / 200) * zoom, o, 0, { on: top })
    put(`t:${group.id}`, under.x, under.y, big === null ? 1 : 1.6, o, 8, {
      room: Math.max(spot.radius * 2 + 30, Math.min(280, W / perRow - 24)),
    })
    for (const tag of group.tags) {
      const place = seen(at.get(tag)!.x, at.get(tag)!.y)
      const size = s * zoom
      put(`h:${tag}`, place.x, place.y, size, o, 2)
      const tight = room < NAME_ROOM
      const name = tight ? SMALL_NAME : 1
      put(`p:${tag}`, place.x, place.y + (CARD.height / 2) * size + 9, name * (big === null ? 1 : 1.6), o, 45, {
        room: room / name,
        tight,
      })
      if (near(spot.y)) fan(tag, place.x, place.y, size, o, 32 * spread, 6 * spread, 10, few)
    }
  }

  if (big !== null) {
    const line = lines.get(big)!
    if (pack === null) {
      const cols = Math.min(line.length, W > 1300 ? 5 : 4)
      const rows = Math.ceil(line.length / cols)
      const rowHeight = Math.max(MIN_ROW, (H - 200) / rows)
      const slot = Math.min(340, (W - 60) / cols)
      const s = Math.min(0.94, (slot * 0.56) / CARD.width, (rowHeight - 10 / rows) / (CARD.height + 90))
      line.forEach((tag, i) => {
        const row = Math.floor(i / cols)
        const inRow = Math.min(cols, line.length - row * cols)
        const spread = hover === `h:${tag}` ? 1.7 : 1
        const x = W / 2 + ((i % cols) - (inRow - 1) / 2) * slot
        const sway = inRow > 1 && rowHeight > 300 ? (i % 2 ? 26 : -18) : 0
        const y = 120 + rowHeight * (row + 0.5) - 14 + sway
        put(`h:${tag}`, x, y, s, 1, 2, { on: true })
        put(`p:${tag}`, x, y + (CARD.height / 2) * s + 22, 1.45, 1, 8, { room: (slot - 16) / 1.45 })
        fan(tag, x, y, s, 1, 30 * spread, 5 * spread, 10 + i * 12)
      })
      if (120 + rowHeight * rows + 80 > H + 1) tall = 120 + rowHeight * rows + 80
    } else {
      const rest = line.filter((tag) => tag !== pack)
      const perRow = Math.max(1, Math.min(rest.length, Math.floor((W - 420) / 110)))
      const restRows = Math.ceil(rest.length / perRow)
      const shelf = 130 * Math.max(0, restRows - 1)
      const list = cardsIn(model, pack, showAll)
      const { s, y0, end } = grid(list, pack, rest.length > 0 ? 150 + shelf : 40, `p:${pack}`, 1.2)
      put(`h:${pack}`, W / 2, y0 + (CARD.height * s) / 2, s, list.length > 0 ? 0 : 1, 2)
      const shelfTop = Math.max(H - 98 - shelf, end + 96)
      const last = rest.length > 0 ? shelfTop + shelf + 72 : end + 40
      if (last > H + 1) tall = last
      const step = Math.min(176, (W - 420) / perRow)
      rest.forEach((tag, i) => {
        const row = Math.floor(i / perRow)
        const inRow = Math.min(perRow, rest.length - row * perRow)
        const spread = hover === `h:${tag}` ? 1.6 : 1
        const x = W / 2 + ((i % perRow) - (inRow - 1) / 2) * step
        const y = shelfTop + row * 130
        put(`h:${tag}`, x, y, 0.27, 1, 2, { on: true })
        put(`p:${tag}`, x, y + 50, 1, 1, 8, { room: step - 8 })
        fan(tag, x, y, 0.27, 1, 38 * spread, 6 * spread, 10)
      })
    }
  } else if (top && arranged.bottom > H + 1) {
    tall = arranged.bottom
  }

  const { loose } = model
  if (nav.loose || model.groups.length === 0) {
    const { end } = grid(loose, '', 40, 'u', 0.9)
    const title = targets.get('u')!
    targets.set('u', { ...title, s: model.groups.length === 0 ? 1.1 : 1.6, room: W - 80 })
    if (end + 40 > H + 1) tall = end + 40
  } else if (loose.length > 0) {
    const o = top ? 1 : 0
    const sink = top ? 0 : 260
    const base = arranged.bottom
    const fits = loose.length <= MAX_LOOSE
    const shown = fits ? loose : loose.slice(0, MAX_LOOSE - 1)
    const places = shown.length + (fits ? 0 : 1)
    const step = Math.min(CARD.width * 0.28 + 18, (W - 80) / places)
    const x = (i: number) => W / 2 + (i - (places - 1) / 2) * step
    shown.forEach((doc, i) => {
      const key = cardKey(doc.id, '')
      const up = hover === key && !docOpen
      put(key, x(i), base - 98 + sink - (up ? 6 : 0), 0.28 * (up ? 1.12 : 1), o, up ? 88 : 20 + i, { on: top })
    })
    if (!fits) put('m', x(places - 1), base - 98 + sink, 0.28 * (hover === 'm' ? 1.12 : 1), o, 40, { on: top })
    put('u', W / 2, base - 46 + sink, 1, o, 8, { room: W - 80 })
  }

  for (const { a, b } of model.ties) {
    const inA = model.groupOf.get(a)!.id === big
    const inB = model.groupOf.get(b)!.id === big
    const o = pack !== null || nav.loose ? 0 : big === null ? 0.62 : inA && inB ? 0.75 : inA || inB ? 0.3 : 0
    put(`l:${a}|${b}`, 0, 0, 1, o, 1)
  }

  for (const [key, target] of targets) {
    if (key[0] === 'c' && matched && !matched.has(splitKey(key).docId)) target.o *= 0.16
  }
  const hovered = hover?.startsWith('c:') && !docOpen ? targets.get(hover) : undefined
  if (hovered?.on) hovered.glow = true
  return { targets, tall }
}
