import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import data from '@/lib/documents/sample-data.json'
import { buildLinks } from '@/lib/documents/rules'
import type { Doc, Tag } from '@/lib/documents/types'
import {
  bigPacks,
  buildPackModel,
  cardPacks,
  coreScores,
  createHomeFinder,
  needsHome,
  tiers,
  type HomeSource,
} from './rules'
import prototype from './prototype-samples.json'
import * as spec from './spec-reference'
import type { BigPack, TagGroup } from './types'

const tag = (name: string): Tag => ({ name, source: 'ai' })
const doc = (id: string, ...names: string[]) => ({ id, tags: names.map(tag) }) as Doc
const samples = data.map((s) => doc(s.id, ...s.tags))

const ids = () => {
  let n = 0
  return () => `big-${++n}`
}
const shape = (groups: { tags: string[] }[]) => groups.map((g) => [...g.tags].sort().join()).sort()

/** 시험을 되풀이해도 같은 결과가 나오는 난수입니다. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}
const shuffle = <T>(list: T[], random: () => number) =>
  list.map((v) => [random(), v] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v)

const THREE = ['기계학습,자연어처리', '논문작성,문헌조사,학습법', '실험설계,인지심리,통계']

describe('카드팩 (CP-01)', () => {
  it('샘플에서 8개가 되고, 문서 하나에만 붙은 태그는 팩이 아니다', () => {
    const packs = cardPacks([...samples, doc('x', '읽는 중')])
    const sizes = Object.fromEntries([...packs].map(([name, list]) => [name, list.length]))
    expect(sizes).toEqual({
      통계: 4,
      기계학습: 3,
      실험설계: 3,
      자연어처리: 2,
      문헌조사: 2,
      논문작성: 2,
      학습법: 2,
      인지심리: 2,
    })
  })
})

describe('큰 팩 (CP-02)', () => {
  it('샘플을 어떤 순서로 하나씩 넣어도 같은 세 묶음이 된다', () => {
    const random = seeded(1)
    for (let turn = 0; turn < 300; turn++) {
      const newId = ids()
      let saved: TagGroup[] = []
      const added: Doc[] = []
      for (const next of shuffle(samples, random)) {
        added.unshift(next)
        saved = bigPacks(added, saved, newId)
      }
      expect(shape(saved)).toEqual(THREE)
    }
  })

  it('명세서의 참고 코드와 결과가 같다', () => {
    const random = seeded(7)
    for (let turn = 0; turn < 150; turn++) {
      const names = Array.from({ length: 4 + Math.floor(random() * 14) }, (_, i) => `태그${i}`)
      const make = (count: number) =>
        Array.from({ length: count }, (_, i) =>
          doc(`${i}`, ...new Set(Array.from({ length: Math.floor(random() * 5) }, () => names[Math.floor(random() * names.length)]))),
        )
      const before = bigPacks(make(12), [], ids())
      const saved = random() < 0.3 ? [] : before.map((g) => ({ ...g, locked: random() < 0.3 }))
      const docs = make(5 + Math.floor(random() * 40))
      const [mine, theirs] = [ids(), ids()]
      const want = spec.bigPacks(docs as unknown as spec.Doc[], structuredClone(saved), () => `new-${theirs()}`)
      expect(bigPacks(docs, saved, () => `new-${mine()}`)).toEqual(want)
    }
  })

  it('직접 고친 묶음은 쪼개거나 서로 합치지 않는다', () => {
    const saved = [
      { id: 'a', tags: ['통계', '문헌조사'], locked: true },
      { id: 'b', tags: ['기계학습'], locked: true },
    ]
    const groups = bigPacks(samples, saved, ids())
    expect(groups.find((g) => g.id === 'a')!.tags).toEqual(expect.arrayContaining(['통계', '문헌조사']))
    expect(groups.find((g) => g.id === 'b')!.tags).not.toContain('통계')
  })

  it('태그가 400개여도 오래 걸리지 않는다', () => {
    const random = seeded(3)
    const docs = Array.from({ length: 1000 }, (_, i) =>
      doc(`${i}`, ...new Set(Array.from({ length: 3 }, () => `태그${Math.floor(random() * 400)}`))),
    )
    const started = performance.now()
    bigPacks(docs, [], ids())
    expect(performance.now() - started).toBeLessThan(2000)
  })
})

describe('카드 등급 (CP-05)', () => {
  const tierNumbers = (docs: Doc[]) => {
    const result = tiers(coreScores(docs, buildLinks(docs)))
    return docs.map((d) => result.get(d.id))
  }

  it('샘플의 점수와 등급이 명세서와 같다', () => {
    const scores = coreScores(samples, buildLinks(samples))
    expect(samples.map((d) => scores.get(d.id))).toEqual([5, 2, 3, 1, 3, 5, 2, 2, 1, 2, 2, 6, 0])
    expect(tierNumbers(samples)).toEqual([1, 3, 2, 3, 2, 1, 3, 3, 3, 3, 3, 0, 4])
  })

  it('참고 코드와 결과가 같고, 문서가 8개보다 적으면 홀로가 없다', () => {
    const random = seeded(11)
    for (let turn = 0; turn < 100; turn++) {
      const docs = Array.from({ length: 1 + Math.floor(random() * 40) }, (_, i) =>
        doc(`${i}`, ...new Set(Array.from({ length: Math.floor(random() * 4) }, () => `t${Math.floor(random() * 9)}`))),
      )
      const want = spec.tiers(docs as unknown as spec.Doc[])
      expect(tierNumbers(docs)).toEqual(docs.map((d) => want.get(d.id)))
      if (docs.length < 8) expect(tierNumbers(docs)).not.toContain(0)
    }
  })
})

describe('대표 팩 (CP-04)', () => {
  const answers = (sources: HomeSource[]) => {
    const old = sources.map((d) => ({ ...d, pages: [d.text] }))
    return {
      mine: sources.map(createHomeFinder(cardPacks(sources))),
      spec: old.map((d) => spec.homePack(d, spec.cardPacks(old))),
    }
  }

  it('시제품의 글에서 명세서의 정답이 나온다', () => {
    const { mine, spec: want } = answers(
      prototype.map((s) => ({ id: `doc-${s.n}`, title: s.title, tags: s.tags.map(tag), text: s.text })),
    )
    expect(mine).toEqual(want)
    expect(mine.map((h) => h?.name ?? null)).toEqual([
      '기계학습', '기계학습', '자연어처리', '자연어처리', '통계', '실험설계', '실험설계',
      '문헌조사', '논문작성', '문헌조사', '인지심리', '인지심리', null,
    ])
  })

  it('앱의 샘플 파일에서도 참고 코드와 결과가 같다', async () => {
    const { mine, spec: want } = answers(
      await Promise.all(
        data.map(async (s) => ({
          id: s.id,
          title: s.title,
          tags: s.tags.map(tag),
          text: (s.pages ?? [await readFile(`public/samples/${s.fileName}`, 'utf8')]).join(' '),
        })),
      ),
    )
    expect(mine).toEqual(want)
  })

  it('다른 문서가 늘었다고 다시 정하지 않는다', () => {
    const packs = new Map([['가', []], ['나', []]])
    const check = (home: Doc['home'], names: string[], changed = false) =>
      needsHome({ tags: names.map(tag), home }, packs, changed)
    expect(check({ name: '가', why: 'near' }, ['가', '나'])).toBe(false)
    expect(check({ name: '가', why: 'near' }, ['가', '나'], true)).toBe(true)
    expect(check({ name: '가', why: 'one' }, ['가', '나'])).toBe(true)
    expect(check({ name: '가', why: 'one' }, ['가'], true)).toBe(false)
    expect(check(null, ['가'])).toBe(true)
    expect(check(null, ['팩 아님'])).toBe(false)
    expect(check({ name: '가', why: 'manual' }, ['가', '나'], true)).toBe(false)
    expect(check({ name: '가', why: 'manual' }, ['나'], true)).toBe(true)
    expect(check({ name: '가', why: 'near' }, [], true)).toBe(true)
  })
})

describe('화면에 그릴 모양', () => {
  const big = (id: string, ...tags: string[]): BigPack => ({ id, tags, locked: false, name: null, color: 0, covers: [] })

  it('큰 팩이 정해지지 않은 태그는 아직 팩으로 보이지 않는다', () => {
    const model = buildPackModel(samples, [big('a', '통계', '실험설계', '사라진 태그')])
    expect([...model.packs.keys()].sort()).toEqual(['실험설계', '통계'])
    expect(model.groups[0].tags).toEqual(['통계', '실험설계'])
    expect(model.loose.map((d) => d.id)).toContain('doc-2')
    expect(model.ties).toEqual([{ a: '통계', b: '실험설계', count: 2 }])
  })

  it('저장한 대표가 팩이 아니면 다른 팩을 대신 쓴다', () => {
    const docs = samples.map((d) => (d.id === 'doc-12' ? { ...d, home: { name: '인지심리', why: 'manual' as const } } : d))
    const model = buildPackModel(docs, [big('a', '통계', '실험설계')])
    expect(model.homes.get('doc-12')!.name).toBe('실험설계')
  })
})
