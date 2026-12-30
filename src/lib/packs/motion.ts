import { CARD } from './card'
import { splitKey, type Layout, type Target } from './layout'

/*
 * 카드팩 보기의 용수철 움직임입니다. (디자인 명세서 6장)
 * 만드는 사람이 확정한 값이므로 강성과 감쇠를 바꾸지 않습니다.
 */

export interface Spring {
  stiffness: number
  damping: number
}

export const SPRINGS = {
  place: { stiffness: 150, damping: 22 },
  size: { stiffness: 150, damping: 22.5 },
  tilt: { stiffness: 170, damping: 20 },
  fade: { stiffness: 220, damping: 30 },
  open: { stiffness: 190, damping: 26 },
  close: { stiffness: 230, damping: 30 },
  light: { stiffness: 34, damping: 12 },
} satisfies Record<string, Spring>

export interface Value {
  now: number
  speed: number
}

/** 용수철을 한 걸음 움직입니다. 멈췄으면 false입니다. */
export function moveSpring(value: Value, to: number, { stiffness, damping }: Spring, dt: number, rest: number): boolean {
  value.speed += (-stiffness * (value.now - to) - damping * value.speed) * dt
  value.now += value.speed * dt
  if (Math.abs(value.now - to) >= rest || Math.abs(value.speed) >= rest * 12) return true
  value.now = to
  value.speed = 0
  return false
}

/** 화면이 느려도 용수철이 튀지 않게 한 장면을 짧게 나눕니다. */
export function substeps(from: number, now: number): { count: number; dt: number } {
  const seconds = Math.min(0.05, Math.max(0.001, (now - from) / 1000))
  const count = Math.max(1, Math.ceil(seconds * 120))
  return { count, dt: seconds / count }
}

export const isCalm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

const PARTS = [
  ['x', SPRINGS.place, 0.05],
  ['y', SPRINGS.place, 0.05],
  ['s', SPRINGS.size, 0.0004],
  ['r', SPRINGS.tilt, 0.02],
  ['o', SPRINGS.fade, 0.004],
  ['light', SPRINGS.light, 0.004],
] as const
type Part = (typeof PARTS)[number][0]
/** drawn은 지금 그려 둔 글자의 크기입니다. */
type Body = Record<Part, Value> & { hold: number; moving: boolean; drawn: number; lit: boolean }

/** 그래픽 장치에 맡겨 매 장면 다시 그리지 않습니다. 없으면 초당 7장면까지 느려집니다. */
const LAYER = 'transform, opacity'

const goal = (target: Target, part: Part) => (part === 'light' ? (target.glow ? 1 : 0) : target[part])
const HALF: Record<string, [number, number]> = {
  c: [CARD.width / 2, CARD.height / 2],
  h: [CARD.width / 2, CARD.height / 2],
  m: [CARD.width / 2, CARD.height / 2],
  b: [200, 200],
}

export interface Change {
  /** 다른 단계로 갔는지. 카드가 차례로 움직입니다. */
  moved: boolean
  /** 카드팩 안에서 스크롤해 나타난 카드는 날아오지 않고 제자리에 있습니다. */
  openPack: string | null
  /** 이미 있던 문서. 새 문서의 카드는 위에서 내려옵니다. */
  known: ReadonlySet<string>
}

export class PackMotion {
  #bodies = new Map<string, Body>()
  #targets = new Map<string, Target>()
  #elements = new Map<string, HTMLElement | SVGLineElement>()
  #frame = 0
  #last = 0
  #hidden: string | null = null
  #sharpening = 0
  /** 모두 멈췄을 때 부릅니다. */
  onRest: () => void = () => {}

  /** 지금 화면에 있는 자리. 문서가 이 자리에서 커집니다. */
  at(key: string): { x: number; y: number; s: number } | null {
    const body = this.#bodies.get(key)
    return body ? { x: body.x.now, y: body.y.now, s: body.s.now } : null
  }

  targetOf = (key: string) => this.#targets.get(key)

  collect(root: HTMLElement) {
    this.#elements.clear()
    for (const element of root.querySelectorAll<HTMLElement | SVGLineElement>('[data-k]')) {
      this.#elements.set(element.dataset.k!, element)
    }
  }

  /** 스크롤을 처음으로 되돌릴 때 카드가 튀지 않게 그만큼 옮깁니다. */
  shift(dy: number) {
    for (const body of this.#bodies.values()) body.y.now += dy
  }

  /** 문서로 커지는 동안 그 카드를 감춥니다. */
  hide(key: string | null) {
    if (this.#hidden === key) return
    const keys = [this.#hidden, key]
    this.#hidden = key
    for (const k of keys) if (k !== null) this.#paint(k)
  }

  update({ targets }: Layout, { moved, openPack, known }: Change) {
    const first = this.#bodies.size === 0
    const still = first || isCalm()
    for (const [key, target] of targets) {
      let body = this.#bodies.get(key)
      if (!body) {
        body = this.#birth(key, target, first || (!moved && key[0] === 'c' && splitKey(key).tag === openPack), known)
        this.#bodies.set(key, body)
      }
      body.hold = moved ? (target.wait ?? 0) : Math.min(body.hold, target.wait ?? 0)
      body.moving = true
      if (still) settle(body, target)
    }
    // 자리를 잃은 것은 팩으로 돌아가며 사라집니다.
    const all = new Map(targets)
    for (const [key, body] of this.#bodies) {
      if (all.has(key)) continue
      if (still || body.o.now < 0.01 || !this.#elements.has(key)) {
        this.#bodies.delete(key)
        continue
      }
      const pack = key[0] === 'c' ? targets.get(`h:${splitKey(key).tag}`) : undefined
      const { x, y, s } = pack ?? { x: body.x.now, y: body.y.now, s: body.s.now }
      all.set(key, { x, y, s, r: 0, o: 0, z: 5, on: false })
      body.hold = 0
      body.moving = true
    }
    this.#targets = all
    for (const key of this.#elements.keys()) this.#paint(key)
    if (still) this.#rest()
    else this.#start()
  }

  stop() {
    clearTimeout(this.#sharpening)
    cancelAnimationFrame(this.#frame)
    this.#frame = 0
  }

  #birth(key: string, target: Target, inPlace: boolean, known: ReadonlySet<string>): Body {
    if (inPlace) return bodyAt(target, target.o)
    if (key[0] !== 'c') return bodyAt(target, 0)
    const { docId, tag } = splitKey(key)
    const loose = this.#bodies.get(`c:${docId}|`)
    if (loose && tag) return bodyAt({ ...target, x: loose.x.now, y: loose.y.now, s: loose.s.now }, loose.o.now)
    if (!known.has(docId)) return bodyAt({ ...target, y: -180 }, 0)
    const pack = tag ? this.#bodies.get(`h:${tag}`) : this.#bodies.get('m')
    return bodyAt(pack ? { ...target, x: pack.x.now, y: pack.y.now, s: pack.s.now } : target, 0)
  }

  #start() {
    if (this.#frame) return
    this.#last = performance.now()
    this.#frame = requestAnimationFrame(this.#tick)
  }

  #tick = (now: number) => {
    this.#frame = 0
    const { count, dt } = substeps(this.#last, now)
    this.#last = now
    let busy = false
    for (const [key, body] of this.#bodies) {
      if (!body.moving) continue
      const target = this.#targets.get(key)!
      for (let i = 0; i < count; i++) {
        if (body.hold > 0) {
          body.hold -= dt
          continue
        }
        let moving = false
        for (const [part, spring, rest] of PARTS) {
          if (moveSpring(body[part], goal(target, part), spring, dt, rest)) moving = true
        }
        body.moving = moving
        if (!moving) break
      }
      busy ||= body.moving
      this.#paint(key)
    }
    // 선은 두 카드팩을 따라다닙니다.
    for (const key of this.#elements.keys()) if (key[0] === 'l') this.#paint(key)
    if (busy) this.#frame = requestAnimationFrame(this.#tick)
    else this.#rest()
  }

  #rest() {
    this.onRest()
    clearTimeout(this.#sharpening)
    this.#sharpening = window.setTimeout(() => this.#sharpen(), 60)
  }

  /** 커진 글자가 흐리지 않도록 크기가 바뀐 것만 맡긴 것을 풀었다가 다시 맡깁니다. */
  #sharpen() {
    if (this.#frame) return
    const changed: string[] = []
    for (const [key, element] of this.#elements) {
      const body = this.#bodies.get(key)
      if (!body || key[0] === 'l' || Math.abs(body.s.now / body.drawn - 1) < 0.01) continue
      body.drawn = body.s.now
      element.style.willChange = ''
      changed.push(key)
    }
    if (changed.length === 0) return
    requestAnimationFrame(() => requestAnimationFrame(() => changed.forEach((key) => this.#paint(key))))
  }

  #paint(key: string) {
    const element = this.#elements.get(key)
    if (!element) return
    const { style } = element
    const body = this.#bodies.get(key)
    const target = this.#targets.get(key)
    if (!body || !target) {
      style.display = 'none'
      return
    }
    const o = key === this.#hidden ? 0 : clamp(body.o.now, 0, 1)
    if (key[0] === 'l') {
      const [a, b] = [element.dataset.a!, element.dataset.b!].map((tag) => this.#bodies.get(`h:${tag}`))
      if (!a || !b) return
      if (o < 0.01 && target.o === 0) {
        style.display = 'none'
        return
      }
      element.setAttribute('x1', String(a.x.now))
      element.setAttribute('y1', String(a.y.now))
      element.setAttribute('x2', String(b.x.now))
      element.setAttribute('y2', String(b.y.now))
      style.opacity = String(o)
      style.display = o < 0.01 ? 'none' : ''
      return
    }
    const [halfW, halfH] = HALF[key[0]] ?? [0, 0]
    const tilt = body.r.now ? ` rotate(${body.r.now}deg)` : ''
    style.transform = `translate(${body.x.now - halfW}px, ${body.y.now - halfH}px)${tilt} scale(${Math.max(0.001, body.s.now)})`
    style.opacity = String(o)
    const gone = o < 0.01 && target.o === 0
    style.willChange = gone ? '' : LAYER
    style.display = gone ? 'none' : ''
    // 문서로 커진 카드도 닫을 때 초점을 받아야 하므로 자리는 남깁니다.
    style.visibility = o < 0.01 && !target.on ? 'hidden' : 'visible'
    style.zIndex = String(target.z)
    style.pointerEvents = target.on ? 'auto' : 'none'
    // 빛은 지나가는 카드만 다시 칠합니다.
    if (key[0] !== 'c' || (!target.glow && body.light.now === 0 && !body.lit)) return
    body.lit = target.glow === true || body.light.now !== 0
    const light = clamp(body.light.now, 0, 1)
    const sheen = element.querySelector<HTMLElement>('[data-sheen]')
    if (sheen) {
      sheen.style.opacity = target.glow ? String(Math.sin(Math.PI * light)) : '0'
      sheen.style.backgroundPosition = `${100 - light * 100}% 0`
    }
    const frame = element.dataset.tier === '0' && element.querySelector<HTMLElement>('[data-frame]')
    if (frame) frame.style.backgroundPosition = `${light * 100}% 0`
  }
}

function bodyAt(target: Target, opacity: number): Body {
  const still = (now: number): Value => ({ now, speed: 0 })
  return {
    x: still(target.x),
    y: still(target.y),
    s: still(target.s),
    r: still(target.r),
    o: still(opacity),
    light: still(0),
    hold: 0,
    moving: true,
    drawn: target.s,
    lit: true,
  }
}

function settle(body: Body, target: Target) {
  for (const [part] of PARTS) body[part] = { now: part === 'light' ? 0 : goal(target, part), speed: 0 }
  body.hold = 0
  body.moving = false
}
