import { EXAMPLE_LINKS, EXAMPLE_NODES } from '@/lib/example-graph'

const PADDING = 70
const xs = EXAMPLE_NODES.map((n) => n.x)
const ys = EXAMPLE_NODES.map((n) => n.y)
const box = [Math.min(...xs) - PADDING, Math.min(...ys) - PADDING, Math.max(...xs) - Math.min(...xs) + 2 * PADDING, Math.max(...ys) - Math.min(...ys) + 2 * PADDING]
const at = new Map(EXAMPLE_NODES.map((n) => [n.id, n]))
const degree = (id: string) => EXAMPLE_LINKS.filter((l) => l.source === id || l.target === id).length

/** 시작 화면을 꾸미는 예시 그래프입니다. 움직이거나 눌러지지 않습니다. */
export function ExampleGraph() {
  return (
    <svg viewBox={box.join(' ')} className="size-full">
      <g stroke="var(--mauve)" strokeOpacity=".4">
        {EXAMPLE_LINKS.map(({ source, target, shared }) => {
          const a = at.get(source)!
          const b = at.get(target)!
          return <line key={`${source} ${target}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={1.2 + (shared.length - 1) * 2.4} vectorEffect="non-scaling-stroke" />
        })}
      </g>
      {EXAMPLE_NODES.map(({ id, x, y, tone }) => (
        <circle key={id} cx={x} cy={y} r={(13 + Math.min(degree(id), 7) * 2.2) / 2} fill={`var(--${tone ?? 'node'})`} />
      ))}
    </svg>
  )
}
