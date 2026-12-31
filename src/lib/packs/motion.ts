/*
 * 문서가 카드에서 커지고 돌아갈 때의 용수철입니다. (디자인 명세서 6장)
 * 만드는 사람이 확정한 값이므로 강성과 감쇠를 바꾸지 않습니다.
 */

export interface Spring {
  stiffness: number
  damping: number
}

export const SPRINGS = {
  open: { stiffness: 190, damping: 26 },
  close: { stiffness: 230, damping: 30 },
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

/** 카드팩을 열 때 팩과 카드가 함께 쓰는 가속입니다. */
export const EASE = 'cubic-bezier(.32,.72,0,1)'
