import { mergeTags, sortByAddedAt } from './rules'
import type { Doc, Tag } from './types'

/** 사용자가 처음에 고른 주제와, 주제 고르기 창을 이미 띄웠는지입니다. (PRD 10-3) */
export interface Topics {
  names: string[]
  asked: boolean
}

/**
 * 문서를 읽고 쓰는 유일한 통로입니다.
 * 지금은 메모리에 두고, 페이즈 6에서 같은 모양으로 DB와 드라이브에 연결합니다.
 */
export interface DocumentStore {
  /** 최근에 넣은 순서 */
  list(): Promise<Doc[]>
  add(docs: Doc[]): Promise<void>
  /** 앱이 붙이는 태그(AI, 간이)는 지운 적이 있으면 건너뜁니다. 직접 붙이면 다시 붙습니다. */
  addTags(docId: string, tags: Tag[]): Promise<void>
  /** 지운 이름을 기억해, 앱이 다시 붙이지 않게 합니다. (AI-03) */
  removeTag(docId: string, name: string): Promise<void>
  /** 뽑은 글자와 태그를 넣고 분석을 끝냅니다. 그사이 직접 붙인 태그는 남깁니다. */
  finishAnalysis(docId: string, result: Pick<Doc, 'pages' | 'status'>, tags: Tag[]): Promise<void>
  getTopics(): Promise<Topics>
  /** 주제 고르기 창은 한 번만 띄웁니다. 띄우는 순간에 부릅니다. (RT-04) */
  markTopicsAsked(): Promise<void>
  addTopics(names: string[]): Promise<void>
}

export function createMemoryStore(loadInitial: () => Promise<Doc[]>): DocumentStore {
  let loading: Promise<void> | null = null
  let docs: Doc[] = []
  // DB에서는 document_tags의 "지운 시각"이 됩니다.
  let topics: Topics = { names: [], asked: false }
  const removed = new Map<string, Set<string>>()

  // 처음 한 번만 불러옵니다. 실패하면 다음에 다시 시도합니다.
  const ready = () => {
    loading ??= loadInitial().then(
      (initial) => {
        docs = sortByAddedAt(initial)
      },
      (error) => {
        loading = null
        throw error
      },
    )
    return loading
  }

  const update = async (docId: string, change: (doc: Doc) => Doc) => {
    await ready()
    docs = docs.map((d) => (d.id === docId ? change(d) : d))
  }

  const attach = (doc: Doc, tags: Tag[]): Doc => {
    const removedNames = removed.get(doc.id)
    const allowed = tags.filter((t) => t.source === 'manual' || !removedNames?.has(t.name))
    for (const tag of allowed) removedNames?.delete(tag.name)
    return { ...doc, tags: mergeTags(doc.tags, allowed) }
  }

  return {
    async list() {
      await ready()
      return docs
    },
    async add(added) {
      await ready()
      docs = sortByAddedAt([...added, ...docs])
    },
    addTags: (docId, tags) => update(docId, (d) => attach(d, tags)),
    removeTag: (docId, name) =>
      update(docId, (d) => {
        removed.set(docId, (removed.get(docId) ?? new Set()).add(name))
        return { ...d, tags: d.tags.filter((t) => t.name !== name) }
      }),
    finishAnalysis: (docId, result, tags) => update(docId, (d) => ({ ...attach(d, tags), ...result })),
    getTopics: async () => topics,
    async markTopicsAsked() {
      topics = { ...topics, asked: true }
    },
    async addTopics(names) {
      topics = { ...topics, names: [...new Set([...topics.names, ...names])] }
    },
  }
}
