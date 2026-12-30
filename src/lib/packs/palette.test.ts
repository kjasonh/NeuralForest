import { describe, expect, it } from 'vitest'
import { nextColor, PACK_COLORS, pickColor, PLAIN_BLOCK } from './palette'

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const luminance = (color: number[]) => {
  const [r, g, b] = color.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: number[], b: number[]) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (high + 0.05) / (low + 0.05)
}

describe('큰 팩의 색 (CP-03)', () => {
  it('어느 색에서도 글자 대비가 4.5:1을 넘는다', () => {
    // 카드의 제목, 아래 줄, 태그, "분석 중" 글자입니다.
    const light = ['#262327', '#564c52', '#47333a', '#7a3f50']
    const dark = ['#e9e6e8', '#dad2d7', '#f4e9ed', '#ffcad4']
    for (const color of [...PACK_COLORS, { light: { block: PLAIN_BLOCK.light }, dark: { block: PLAIN_BLOCK.dark } }]) {
      for (const text of light) expect(contrast(rgb(text), rgb(color.light.block))).toBeGreaterThan(4.5)
      for (const text of dark) expect(contrast(rgb(text), rgb(color.dark.block))).toBeGreaterThan(4.5)
      // 다크 모드의 AI 태그는 흰색을 15% 섞은 바탕입니다.
      const chip = rgb(color.dark.block).map((v) => v * 0.85 + 255 * 0.15)
      expect(contrast(rgb('#f4e9ed'), chip)).toBeGreaterThan(4.5)
    }
  })

  it('열두 개까지는 다른 큰 팩과 겹치지 않고, 매번 같은 색이 아니다', () => {
    const used: number[] = []
    for (let i = 0; i < 12; i++) used.push(pickColor(used))
    expect(new Set(used).size).toBe(12)
    expect(pickColor(used)).toBeLessThan(12)
    expect(new Set([0, 0.3, 0.6, 0.99].map((r) => pickColor([], () => r))).size).toBe(4)
  })

  it('색 바꾸기는 다른 큰 팩이 쓰는 색을 건너뛴다', () => {
    const groups = [{ id: 'a', color: 11 }, { id: 'b', color: 0 }, { id: 'c', color: 1 }]
    expect(nextColor(groups, 'a')).toBe(2)
  })
})
