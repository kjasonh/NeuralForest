import { mergeTags, sortByAddedAt } from './rules'
import { organize } from '@/lib/packs/organize'
import type { BigPack, Tier } from '@/lib/packs/types'
import type { Preview } from './preview'
import { findSnippet } from './rules'
import type { Hits } from './use-body-search'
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
  preview: Preview | null
  /** 이미 드라이브에 있는 원본의 번호. 있으면 올리지 않고 연결합니다. (IN-09) */
  linkTo?: string | null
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
  /** 본문에서 찾습니다. 하루 한도를 넘으면 limit입니다. */
  search(query: string, signal: AbortSignal): Promise<Hits | 'limit'>
  /** 문서를 지웁니다. 드라이브의 원본은 trashOriginal일 때만 휴지통으로 옮기고, 옮기지 못했으면 false입니다. (ST-05) */
  remove(docId: string, trashOriginal: boolean): Promise<{ originalTrashed: boolean }>
  /** 원본을 열 수 있는 주소를 돌려줍니다. */
  openOriginal(doc: Pick<Doc, 'id' | 'file' | 'driveFileId'>): Promise<string>
  /** 앱이 붙이는 태그(AI, 간이)는 지운 적이 있으면 건너뜁니다. 직접 붙이면 다시 붙습니다. */
  addTags(docId: string, tags: Tag[]): Promise<void>
  /** 지운 이름을 기억해, 앱이 다시 붙이지 않게 합니다. (AI-03) */
  removeTag(docId: string, name: string): Promise<void>
  /** 뽑은 글자, 한 줄 설명, 태그, 상태를 저장합니다. 그사이 직접 붙인 태그는 남깁니다. */
  saveAnalysis(docId: string, result: Pick<Doc, 'pages' | 'status' | 'summary'>, tags: Tag[]): Promise<void>
  getTopics(): Promise<Topics>
  /** 주제 고르기 창은 한 번만 띄웁니다. 띄우는 순간에 부릅니다. (RT-04) */
  markTopicsAsked(): Promise<void>
  addTopics(names: string[]): Promise<void>
  /** 방금 만든 첫 쪽 그림을 카드에 보여 줍니다. 저장은 persist가 합니다. */
  showPreview(docId: string, preview: Preview): Promise<void>
  /** 첫 쪽 그림의 주소. 없거나 받지 못하면 null입니다. */
  loadPreview(docId: string): Promise<string | null>
  packs(): Promise<BigPack[]>
  /** 큰 팩과 대표 팩을 다시 맞춥니다. docIds는 새로 넣었거나 태그를 고친 문서입니다. */
  organize(docIds: string[]): Promise<void>
  /** 큰 팩의 이름이나 색을 직접 바꿉니다. 이름이 null이면 든 카드팩의 이름을 씁니다. */
  updatePack(packId: string, change: { name?: string | null; color?: number }): Promise<void>
  pickHome(docId: string, name: string): Promise<void>
  pickTier(docId: string, tier: Tier | null): Promise<void>
}

/** 첫 쪽 그림의 주소를 한 번만 만들어 씁니다. */
export function createPreviewUrls(load: (docId: string) => Promise<Blob | null>) {
  const urls = new Map<string, Promise<string | null>>()
  return {
    set: (docId: string, image: Blob) => void urls.set(docId, Promise.resolve(URL.createObjectURL(image))),
    remove(docId: string) {
      void urls.get(docId)?.then((url) => url && URL.revokeObjectURL(url))
      urls.delete(docId)
    },
    /** 저장하면서 문서 번호가 바뀌었을 때 */
    move(from: string, to: string) {
      const url = urls.get(from)
      if (url && from !== to) urls.set(to, url)
    },
    get(docId: string) {
      let url = urls.get(docId)
      if (!url) {
        url = load(docId).then(
          (image) => image && URL.createObjectURL(image),
          () => {
            // 받지 못한 것은 기억하지 않아 다음에 다시 받습니다.
            urls.delete(docId)
            return null
          },
        )
        urls.set(docId, url)
      }
      return url
    },
  }
}

export function createMemoryStore(
  loadInitial: () => Promise<Doc[]>,
  drawPreview: (doc: Doc) => Promise<Blob | null> = async () => null,
): DocumentStore {
  let packs: BigPack[] = []
  let lastPack = 0
  const previews = createPreviewUrls(async (docId) => {
    const doc = docs.find((d) => d.id === docId)
    return doc ? drawPreview(doc) : null
  })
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
    search: async (query) =>
      new Map(
        docs.flatMap((d) => {
          const hit = findSnippet(d, query)
          return hit ? [[d.id, hit] as const] : []
        }),
      ),
    async remove(docId) {
      docs = docs.filter((d) => d.id !== docId)
      previews.remove(docId)
      return { originalTrashed: true }
    },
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
    showPreview(docId, { image }) {
      previews.set(docId, image)
      return update(docId, (d) => ({ ...d, hasPreview: true }))
    },
    loadPreview: (docId) => previews.get(docId),
    packs: async () => packs,
    async organize(docIds) {
      await ready()
      const result = await organize({
        docs,
        saved: packs,
        changed: new Set(docIds),
        newId: () => `pack-${++lastPack}`,
        readTexts: async (ids) => new Map(docs.filter((d) => ids.includes(d.id)).map((d) => [d.id, d.pages.join(' ')])),
      })
      packs = result.packs
      docs = docs.map((d) => (result.homes.has(d.id) ? { ...d, home: result.homes.get(d.id)! } : d))
    },
    async updatePack(packId, change) {
      packs = packs.map((g) => (g.id === packId ? { ...g, ...change, locked: true } : g))
    },
    pickHome: (docId, name) => update(docId, (d) => ({ ...d, home: { name, why: 'manual' } })),
    pickTier: (docId, tierPick) => update(docId, (d) => ({ ...d, tierPick })),
  }
}
