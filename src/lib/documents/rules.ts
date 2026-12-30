import { MAX_TAG_LENGTH } from '@/lib/ai/contract'
import type { Doc, DocLink, DocType, RelatedDoc, Snippet, Tag, TagCount } from './types'

/*
 * 화면과 저장 방식을 모르는 계산 규칙입니다. 규칙을 바꾸면 rules.test.ts도 함께 고칩니다.
 */

const COLLAPSED_TAGS = 10
const SCAN_CHARS_PER_PAGE = 20

export const plainText = (markdown: string) =>
  markdown
    .replace(/^#+\s*/gm, '')
    .replace(/^\s*(?:[-*]|\d+\.)\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()

// 긴 책은 글자를 다듬는 데 시간이 걸리므로, 검색어를 넣을 때마다 다시 하지 않게 기억합니다.
const searchTexts = new WeakMap<string[], { text: string; lower: string }>()

function searchText(doc: Doc) {
  let cached = searchTexts.get(doc.pages)
  if (!cached) {
    const text = plainText(doc.pages.join('\n'))
    cached = { text, lower: text.toLowerCase() }
    searchTexts.set(doc.pages, cached)
  }
  return cached
}

/** 뽑은 글자가 쪽당 평균 20자보다 적은 PDF는 스캔 문서로 봅니다. (FD-06) */
export function isScanned(type: DocType, pages: string[]): boolean {
  if (type !== 'pdf') return false
  const chars = pages.reduce((sum, page) => sum + page.replace(/\s/g, '').length, 0)
  return chars < SCAN_CHARS_PER_PAGE * Math.max(pages.length, 1)
}

/** 카드에 보여 줄 MD 본문의 앞부분입니다. PDF는 첫 쪽 그림을 씁니다. */
export const excerptOf = (type: DocType, pages: string[]) => (type === 'md' ? (pages[0] ?? '').slice(0, 500) : '')

/** 최근에 넣은 문서가 위에 옵니다. (FD-01) */
export function sortByAddedAt(docs: Doc[]): Doc[] {
  return [...docs].sort((a, b) => Date.parse(b.addedAt) - Date.parse(a.addedAt))
}

/** 이미 있는 이름은 건너뛰고 태그를 뒤에 붙입니다. */
export function mergeTags(current: Tag[], added: Tag[]): Tag[] {
  const names = new Set(current.map((t) => t.name))
  const result = [...current]
  for (const tag of added) {
    if (names.has(tag.name)) continue
    names.add(tag.name)
    result.push(tag)
  }
  return result
}

/** 쉼표로 나눠 적은 글자를 태그 이름으로 바꿉니다. */
export function parseTagInput(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim().replace(/^#/, '').slice(0, MAX_TAG_LENGTH).trim())
    .filter(Boolean)
}

export function buildLinks(docs: Doc[]): DocLink[] {
  const links: DocLink[] = []
  for (let i = 0; i < docs.length; i++) {
    const names = new Set(docs[i].tags.map((t) => t.name))
    if (names.size === 0) continue
    for (let j = i + 1; j < docs.length; j++) {
      const shared = docs[j].tags.map((t) => t.name).filter((n) => names.has(n))
      if (shared.length > 0) {
        links.push({ source: docs[i].id, target: docs[j].id, shared })
      }
    }
  }
  return links
}

/** 겹치는 태그가 많은 순서입니다. 수가 같으면 목록에서 위에 있는 문서가 먼저입니다. (GR-06) */
export function getRelated(docs: Doc[], docId: string, limit = 5): RelatedDoc[] {
  const current = docs.find((d) => d.id === docId)
  if (!current) return []
  const names = new Set(current.tags.map((t) => t.name))
  return docs
    .filter((d) => d.id !== docId)
    .map((doc) => ({ doc, shared: doc.tags.map((t) => t.name).filter((n) => names.has(n)) }))
    .filter((r) => r.shared.length > 0)
    .sort((a, b) => b.shared.length - a.shared.length)
    .slice(0, limit)
}

export function getTagCounts(docs: Doc[]): TagCount[] {
  const counts = new Map<string, number>()
  for (const doc of docs) {
    for (const tag of doc.tags) counts.set(tag.name, (counts.get(tag.name) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
}

/**
 * 접었을 때 보여 줄 태그입니다. 많은 순서로 10개와, 그 밖에 골라 둔 태그입니다. (FD-07)
 * 문서에서 모두 지워진 태그도 골라 두었으면 남겨, 조건을 풀 수 있게 합니다.
 */
export function listTags(counts: TagCount[], selected: string[], expanded: boolean) {
  const known = new Set(counts.map((t) => t.name))
  const gone = selected.filter((name) => !known.has(name)).map((name) => ({ name, count: 0 }))
  const shown = counts.filter((t, i) => expanded || i < COLLAPSED_TAGS || selected.includes(t.name))
  return {
    tags: [...shown, ...gone],
    hiddenCount: counts.length - shown.length,
    canCollapse: expanded && counts.length > COLLAPSED_TAGS,
  }
}

export function filterDocs(docs: Doc[], query: string, selectedTags: string[]): Doc[] {
  const q = query.trim().toLowerCase()
  return docs.filter((doc) => {
    if (!selectedTags.every((name) => doc.tags.some((t) => t.name === name))) return false
    if (!q) return true
    return (
      doc.title.toLowerCase().includes(q) ||
      doc.tags.some((t) => t.name.toLowerCase().includes(q)) ||
      searchText(doc).lower.includes(q)
    )
  })
}

export function findSnippet(doc: Doc, query: string): Snippet | null {
  const q = query.trim().toLowerCase()
  if (!q) return null
  const { text, lower } = searchText(doc)
  const index = lower.indexOf(q)
  if (index < 0) return null
  const start = Math.max(0, index - 14)
  const end = Math.min(text.length, index + q.length + 28)
  return {
    before: (start > 0 ? '…' : '') + text.slice(start, index),
    match: text.slice(index, index + q.length),
    after: text.slice(index + q.length, end) + (end < text.length ? '…' : ''),
  }
}
