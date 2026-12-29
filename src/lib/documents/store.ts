import { mergeTags, sortByAddedAt } from './rules'
import type { Doc, Tag } from './types'

/**
 * 문서를 읽고 쓰는 유일한 통로입니다.
 * 지금은 메모리에 두고, 페이즈 6에서 같은 모양으로 DB와 드라이브에 연결합니다.
 */
export interface DocumentStore {
  /** 최근에 넣은 순서 */
  list(): Promise<Doc[]>
  add(docs: Doc[]): Promise<void>
  addTags(docId: string, tags: Tag[]): Promise<void>
  removeTag(docId: string, name: string): Promise<void>
  /** 분석이 끝난 문서에 태그를 붙입니다. 그사이 직접 붙인 태그는 남깁니다. */
  finishAnalysis(docId: string, tags: Tag[]): Promise<void>
}

export function createMemoryStore(loadInitial: () => Promise<Doc[]>): DocumentStore {
  let loading: Promise<void> | null = null
  let docs: Doc[] = []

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

  return {
    async list() {
      await ready()
      return docs
    },
    async add(added) {
      await ready()
      docs = sortByAddedAt([...added, ...docs])
    },
    addTags: (docId, tags) => update(docId, (d) => ({ ...d, tags: mergeTags(d.tags, tags) })),
    removeTag: (docId, name) =>
      update(docId, (d) => ({ ...d, tags: d.tags.filter((t) => t.name !== name) })),
    finishAnalysis: (docId, tags) =>
      update(docId, (d) => ({ ...d, status: 'done', tags: mergeTags(d.tags, tags) })),
  }
}
