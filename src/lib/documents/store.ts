import { mergeTags, sortByAddedAt } from './rules'
import type { Doc, ImportMode, Tag } from './types'

/** 사용자가 처음에 고른 주제와, 주제 고르기 창을 이미 띄웠는지입니다. (PRD 10-3) */
export interface Topics {
  names: string[]
  asked: boolean
}

export interface SaveInput {
  file: File
  pages: string[]
  mode: ImportMode
}

export type SaveFailure = 'disconnected' | 'login' | 'full' | 'too_long' | 'failed' | 'duplicate'

export class SaveError extends Error {
  constructor(readonly reason: SaveFailure) {
    super(reason)
  }
}

/**
 * 문서를 읽고 쓰는 유일한 통로입니다.
 * 로그인하면 DB와 드라이브(remote-store.ts)를, 샘플을 열면 메모리를 씁니다.
 */
export interface DocumentStore {
  /** 최근에 넣은 순서 */
  list(): Promise<Doc[]>
  /** 목록에 보여 줍니다. 아직 저장한 것은 아닙니다. 번호가 같으면 바꿉니다. */
  add(docs: Doc[]): Promise<void>
  /** 원본과 글자를 저장하고 문서 번호를 돌려줍니다. 실패하면 SaveError를 던집니다. (ST-08) */
  persist(docId: string, input: SaveInput): Promise<string>
  /** 저장한 글자를 불러옵니다. */
  loadPages(docId: string): Promise<string[]>
  /** 원본을 열 수 있는 주소를 돌려줍니다. */
  openOriginal(doc: Pick<Doc, 'id' | 'file' | 'driveFileId'>): Promise<string>
  /** 앱이 붙이는 태그(AI, 간이)는 지운 적이 있으면 건너뜁니다. 직접 붙이면 다시 붙습니다. */
  addTags(docId: string, tags: Tag[]): Promise<void>
  /** 지운 이름을 기억해, 앱이 다시 붙이지 않게 합니다. (AI-03) */
  removeTag(docId: string, name: string): Promise<void>
  /** 뽑은 글자, 태그, 상태를 저장합니다. 그사이 직접 붙인 태그는 남깁니다. */
  saveAnalysis(docId: string, result: Pick<Doc, 'pages' | 'status'>, tags: Tag[]): Promise<void>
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
    persist: async (docId) => docId,
    loadPages: async (docId) => docs.find((d) => d.id === docId)?.pages ?? [],
    openOriginal: async (doc) => doc.file,
    addTags: (docId, tags) => update(docId, (d) => attach(d, tags)),
    removeTag: (docId, name) =>
      update(docId, (d) => {
        removed.set(docId, (removed.get(docId) ?? new Set()).add(name))
        return { ...d, tags: d.tags.filter((t) => t.name !== name) }
      }),
    saveAnalysis: (docId, result, tags) => update(docId, (d) => ({ ...attach(d, tags), ...result })),
    getTopics: async () => topics,
    async markTopicsAsked() {
      topics = { ...topics, asked: true }
    },
    async addTopics(names) {
      topics = { ...topics, names: [...new Set([...topics.names, ...names])] }
    },
  }
}
