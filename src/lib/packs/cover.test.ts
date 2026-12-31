import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BOX_SIZE, layoutName, pickTree, placeCovers, textWidth, treeArt, treeStage, TREES } from './cover'
import { boxesOf, boxName, groupTies, starsOf } from './shelf'
import type { BigPack, Cover } from './types'

const tags = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `태그${i + from}`)
const group = (covers: Cover[], name: string | null = null, id = 'g'): BigPack => ({ id, name, color: 0, locked: false, tags: covers.map((c) => c.tag), covers })

describe('표지의 나무', () => {
  it('어떤 나무와 문서 수를 넣어도 파일에 있는 그림을 부른다', () => {
    const file = readFileSync('public/pack-trees.svg', 'utf8')
    for (let tree = 0; tree < TREES; tree++) {
      for (const docs of [2, 5, 9, 20, 50]) expect(file).toContain(`id="${treeArt(tree, docs).id}"`)
    }
  })

  it('문서가 늘면 같은 나무가 자란다', () => {
    expect([2, 3, 4, 7, 8, 14, 15, 25, 26, 900].map(treeStage)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5])
    expect(treeArt(17, 3).id.slice(0, -1)).toBe(treeArt(17, 4).id.slice(0, -1))
  })

  it('한 상자에 네 종류가 고르게 섞이고 같은 모양이 없다', () => {
    const covers = placeCovers(tags(BOX_SIZE), [])
    const kinds = covers.map((c) => Math.floor(c.tree / 10))
    expect([0, 1, 2, 3].map((k) => kinds.filter((kind) => kind === k).length)).toEqual([3, 3, 3, 3])
    expect(new Set(covers.map((c) => `${Math.floor(c.tree / 10)}-${c.tree % 5}`)).size).toBe(BOX_SIZE)
    expect(pickTree([], '통계')).toBe(pickTree([], '통계'))
  })
})

describe('카드팩의 자리', () => {
  it('이미 꽂힌 카드팩은 옮기지 않고, 새 카드팩은 빈자리부터 채운다', () => {
    const first = placeCovers(tags(14), [])
    const kept = first.filter((c) => c.tag !== '태그3')
    const next = placeCovers(['새 팩', '더 새 팩', ...kept.map((c) => c.tag)], kept)
    for (const cover of kept) expect(next).toContainEqual(cover)
    expect(next.find((c) => c.tag === '새 팩')!.slot).toBe(3)
    expect(next.find((c) => c.tag === '더 새 팩')!.slot).toBe(14)
    expect(new Set(next.map((c) => c.slot)).size).toBe(next.length)
  })

  it('다른 큰 팩에서 온 카드팩도 나무는 그대로다', () => {
    expect(placeCovers(['온 팩'], [], new Map([['온 팩', 23]]))).toEqual([{ tag: '온 팩', slot: 0, tree: 23 }])
  })

  it('앞 상자가 비면 번호를 당긴다', () => {
    const covers = placeCovers(tags(26), []).filter((c) => c.slot >= BOX_SIZE)
    expect(boxesOf([group(covers)]).map((b) => [b.id, b.no, b.of, b.tags.length])).toEqual([['g:1', 1, 2, 12], ['g:2', 2, 2, 2]])
  })
})

describe('이름', () => {
  it('어떤 이름도 폭을 넘거나 두 줄을 넘지 않는다', () => {
    const names = ['법', '통계', '데이터베이스', '표본 설계와 추출', 'Reinforcement Learning', 'Thermodynamics', '유기화학 반응 메커니즘', '가'.repeat(20), 'W'.repeat(20), 'A 아주긴이름의태그입니다', '가 '.repeat(9) + '가']
    for (const name of names) {
      const { size, lines } = layoutName(name)
      expect(lines.length).toBeLessThanOrEqual(2)
      expect(size).toBeGreaterThanOrEqual(7)
      for (const line of lines) expect(textWidth(line) * size).toBeLessThanOrEqual(62.01)
    }
  })

  it('낱말을 중간에서 자르지 않는다', () => {
    expect(layoutName('Reinforcement Learning').lines).toEqual(['Reinforcement', 'Learning'])
    expect(layoutName('Thermodynamics').lines).toEqual(['Thermodynamics'])
    expect(layoutName('유기화학 반응 메커니즘').lines.join(' ')).toBe('유기화학 반응 메커니즘')
  })

  it('상자에는 문서가 많은 카드팩 두 개를 적고, 직접 지은 이름이 먼저다', () => {
    const size = (tag: string) => ({ 가: 2, 나: 9, 다: 5 })[tag] ?? 0
    const covers = placeCovers(['가', '나', '다'], [])
    const [box] = boxesOf([group(covers)])
    expect(boxName(box, size)).toBe('나 · 다 외 1')
    expect(boxName(box, size, 3.2)).toBe('나 외 2')
    const [long] = boxesOf([group(placeCovers(['Reinforcement Learning', '가'], []))])
    expect(boxName(long, (tag) => tag.length, 9)).toMatch(/^Reinforce.*… 외 1$/)
    expect(boxName({ ...box, group: group(covers, '내 연구') }, size)).toBe('내 연구')
  })
})

it('큰 팩끼리 함께 든 문서는 한 번만 센다', () => {
  const [one, two] = [group([], null, 'one'), group([], null, 'two')]
  const of = new Map([['가', one], ['나', one], ['다', two]])
  const docs = (...ids: string[]) => ids.map((id) => ({ id }))
  // 1번은 one의 카드팩 두 개와 two에 모두 들었습니다. 3번은 one 안에서만 겹칩니다.
  const ties = groupTies(new Map([['가', docs('1', '2', '3')], ['나', docs('1', '3')], ['다', docs('1', '2', '4')]]), of)
  expect(ties.get('one')).toEqual(new Map([['two', 2]]))
  expect(ties.get('two')).toEqual(new Map([['one', 2]]))
})

describe('상자의 별', () => {
  const stars = (...totals: number[]) => {
    const all = starsOf(new Map(totals.map((n, i) => [`${i}`, new Map([['x', n]])])), totals.length)
    return totals.map((_, i) => all.get(`${i}`) ?? 0)
  }

  it('평균보다 뚜렷하게 많이 겹치는 상자에만 붙는다', () => {
    expect(stars(20, 20, 20, 20)).toEqual([0, 0, 0, 0])
    expect(stars(30, 18, 16, 16)).toEqual([1, 0, 0, 0])
    expect(stars(4, 0, 0, 0)).toEqual([0, 0, 0, 0])
    expect(starsOf(new Map(), 0).size).toBe(0)
  })

  it('문서가 열 배로 늘어도 별은 그대로다', () => {
    expect(stars(300, 180, 160, 160)).toEqual(stars(30, 18, 16, 16))
  })

  it('로그로 늘고 세 개에서 멈춘다', () => {
    // 평균이 10이라 12.5, 18.75, 28.125에서 하나씩 늘어납니다.
    expect(stars(12, 8, 10, 10)).toEqual([0, 0, 0, 0])
    expect(stars(13, 7, 10, 10)[0]).toBe(1)
    expect(stars(19, 1, 10, 10)[0]).toBe(2)
    expect(stars(29, 1, 5, 5)[0]).toBe(3)
    expect(stars(5000, 1, 1, 1, 1, 1, 1, 1, 1, 1)[0]).toBe(3)
  })
})
