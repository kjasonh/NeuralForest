import type { Doc } from '@/lib/documents/types'
import { placeCovers } from './cover'
import { pickColor } from './palette'
import { bigPacks, cardPacks, comparedDocs, createHomeFinder, needsHome, saidHome, type HomeSource } from './rules'
import type { BigPack, Home } from './types'

/*
 * 문서를 넣거나 지우거나 태그를 고친 뒤에 큰 팩과 대표 팩을 다시 맞춥니다.
 * 저장 방식을 모르므로 서버와 샘플 모드가 함께 씁니다.
 */

export type OrganizeDoc = Pick<Doc, 'id' | 'title' | 'tags' | 'home'>

interface Input {
  /** 최근에 넣은 순서 */
  docs: OrganizeDoc[]
  saved: BigPack[]
  /** 새로 넣었거나 태그를 고친 문서 */
  changed: ReadonlySet<string>
  /** 문서 앞부분의 글자를 읽습니다. 꼭 필요한 문서만 부릅니다. */
  readTexts: (ids: string[]) => Promise<ReadonlyMap<string, string>>
  newId: () => string
}

export interface Organized {
  packs: BigPack[]
  /** 바뀐 문서의 대표 팩. 팩에서 빠졌으면 null입니다. */
  homes: Map<string, Home | null>
}

export async function organize({ docs, saved, changed, readTexts, newId }: Input): Promise<Organized> {
  const old = new Map(saved.map((g) => [g.id, g]))
  const packs: BigPack[] = []
  const used = saved.map((g) => g.color)
  const members = cardPacks(docs)
  const size = (tag: string) => members.get(tag)!.length
  const trees = new Map(saved.flatMap((g) => g.covers.map((c) => [c.tag, c.tree] as const)))
  for (const group of bigPacks(docs, saved, newId)) {
    const before = old.get(group.id)
    // 색은 큰 팩이 생길 때 한 번만 고르고, 그 뒤로는 그 팩을 따라갑니다. (CP-03)
    const color = before?.color ?? pickColor(used)
    if (!before) used.push(color)
    const covers = placeCovers([...group.tags].sort((a, b) => size(b) - size(a)), before?.covers ?? [], trees)
    packs.push({ ...group, name: before?.name ?? null, color, covers })
  }

  const texts = new Map<string, string>()
  const load = async (ids: string[]) => {
    const missing = [...new Set(ids)].filter((id) => !texts.has(id))
    if (missing.length === 0) return
    const read = await readTexts(missing)
    for (const id of missing) texts.set(id, read.get(id) ?? '')
  }
  const withText = (list: OrganizeDoc[]): HomeSource[] =>
    list.map((d) => ({ id: d.id, title: d.title, tags: d.tags, text: texts.get(d.id) ?? '' }))

  const packsOf = (doc: OrganizeDoc) => doc.tags.map((t) => t.name).filter((name) => members.has(name))
  const homes = new Map<string, Home | null>()
  const undecided: OrganizeDoc[] = []
  const targets = docs.filter((d) => needsHome(d, members, changed.has(d.id)))
  // 팩이 둘 이상일 때만 글을 읽습니다.
  await load(targets.filter((d) => packsOf(d).length > 1).map((d) => d.id))
  for (const doc of targets) {
    const mine = packsOf(doc)
    if (mine.length === 0) homes.set(doc.id, null)
    else if (mine.length === 1) homes.set(doc.id, { name: mine[0], why: 'one' })
    else {
      const said = saidHome(withText([doc])[0], mine)
      if (said) homes.set(doc.id, said)
      else undecided.push(doc)
    }
  }
  if (undecided.length > 0) {
    await load(undecided.flatMap((d) => packsOf(d).flatMap((name) => comparedDocs(d, members.get(name)!).map((o) => o.id))))
    const find = createHomeFinder(cardPacks(withText(docs)))
    for (const doc of withText(undecided)) homes.set(doc.id, find(doc))
  }
  return { packs, homes }
}
