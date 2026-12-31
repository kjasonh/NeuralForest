import { downloadOriginal, DriveError, findOriginal, trashOriginal, uploadOriginal } from '@/lib/drive/client'
import { mergeTags, sortByAddedAt } from './rules'
import type { BigPack, Home } from '@/lib/packs/types'
import { createPreviewCache, toBase64 } from './preview'
import { createPreviewUrls, SaveError, type DocumentStore, type SaveInput, type Topics } from './store'
import type { BodyHit, Doc, Tag } from './types'

/*
 * 로그인한 사람의 보관함입니다. 글자, 태그, 한 줄 설명, 첫 쪽 그림은 우리 서버에, 원본은 드라이브에 저장합니다. (ST-02, ST-03)
 * 서버에 저장한 뒤에 화면의 목록을 고칩니다.
 */

export class LoginRequiredError extends Error {}

class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code)
  }
}

async function api<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method,
    signal,
    ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  })
  if (response.status === 401) throw new LoginRequiredError()
  const answer = (await response.json().catch(() => ({}))) as T & { error?: string }
  if (!response.ok) throw new ApiError(response.status, answer.error ?? 'failed')
  return answer
}

/** 서버 함수가 받을 수 있는 크기(4.5MB)를 넘지 않게 나눕니다. */
const MAX_CHUNK_BYTES = 3_500_000

export function splitPages(pages: string[], maxBytes = MAX_CHUNK_BYTES): { no: number; text: string }[][] {
  const encoder = new TextEncoder()
  const chunks: { no: number; text: string }[][] = []
  let size = Infinity
  for (const [index, text] of pages.entries()) {
    // JSON으로 바꾸면 따옴표와 줄바꿈이 길어지므로 바꾼 뒤의 크기로 셉니다.
    const bytes = encoder.encode(JSON.stringify(text)).length + 30
    if (bytes > maxBytes) throw new SaveError('too_long')
    if (size + bytes > maxBytes) {
      chunks.push([])
      size = 0
    }
    chunks.at(-1)!.push({ no: index + 1, text })
    size += bytes
  }
  return chunks
}

type ServerDoc = Omit<Doc, 'file' | 'pages' | 'unsaved'> & { saved: boolean }

export interface ServerLibrary {
  docs: ServerDoc[]
  packs: BigPack[]
  topics: Topics
}

/** 최근에 연 원본은 이만큼까지 들고 있어 다시 열 때 바로 보입니다. 방금 연 것은 더 커도 남깁니다. */
const KEEP_OPEN = 5
const KEEP_BYTES = 60_000_000

/** 화면에 글자를 보여 주는 MD와 분석이 끝나지 않은 문서만 글자를 들고 있습니다. PDF 교재는 글자만 수 MB입니다. */
const keepsText = ({ type, status }: Pick<Doc, 'type' | 'status'>) => type === 'md' || status === 'analyzing'

/** owner는 첫 쪽 그림을 브라우저에 보관할 때 계정을 나누는 이름이고, received는 이미 받아 둔 보관함입니다. */
export function createRemoteStore(owner = '', received?: ServerLibrary): DocumentStore {
  let packs: BigPack[] = []
  const cache = createPreviewCache(owner)
  const previews = createPreviewUrls(async (docId) => {
    const kept = await cache.read(docId)
    if (kept) return kept
    const response = await fetch(`/api/documents/${docId}/preview`)
    if (response.status === 404) return null
    if (!response.ok) throw new ApiError(response.status, 'failed')
    const image = await response.blob()
    await cache.write(docId, image)
    return image
  })
  let loading: Promise<void> | null = null
  let docs: Doc[] = []
  let topics: Topics = { names: [], asked: false }
  /** 아직 서버에 자리가 없는 문서. 그동안 붙인 태그는 저장이 끝날 때 함께 보냅니다. */
  const local = new Set<string>()
  /** 드라이브에서 받은 원본의 주소. 최근에 연 순서이고, 받기 전의 크기는 0입니다. */
  const opened = new Map<string, { address: Promise<string>; size: number }>()
  const forget = (docId: string) => {
    void opened.get(docId)?.address.then(URL.revokeObjectURL, () => {})
    opened.delete(docId)
  }
  const trimOpened = () => {
    let total = [...opened.values()].reduce((sum, { size }) => sum + size, 0)
    for (const [docId, { size }] of [...opened].slice(0, -1)) {
      if (opened.size <= KEEP_OPEN && total <= KEEP_BYTES) return
      forget(docId)
      total -= size
    }
  }

  const ready = () => {
    loading ??= (received ? Promise.resolve(received) : api<ServerLibrary>('GET', 'library')).then(
      (library) => {
        docs = library.docs.map(({ saved, ...doc }) => ({ ...doc, file: '', pages: [], unsaved: !saved }))
        packs = library.packs
        topics = library.topics
      },
      (error) => {
        loading = null
        throw error
      },
    )
    return loading
  }

  const update = (docId: string, change: (doc: Doc) => Doc) => {
    docs = docs.map((d) => (d.id === docId ? change(d) : d))
  }

  async function save(doc: Doc, { file, pages, mode, preview, linkTo }: SaveInput): Promise<string> {
    // 보낼 수 없는 글이면 드라이브에 올리기 전에 멈춥니다.
    const chunks = splitPages(pages)
    const inUse = new Set(docs.flatMap((d) => (d.driveFileId && d.id !== doc.id ? [d.driveFileId] : [])))
    // 자리를 만드는 동안 함께 물어봐 넣는 시간이 늘지 않게 합니다.
    const kept = linkTo ? null : findOriginal(file.name, doc.hash, inUse)
    const created = await api<{ id: string; driveFileId: string | null }>('POST', 'documents', {
      id: doc.id,
      title: doc.title,
      type: doc.type,
      hash: doc.hash,
      pageCount: pages.length,
      addedAt: doc.addedAt,
      mode,
    })
    const path = `documents/${created.id}`
    let { driveFileId } = created
    let driveLinked = false
    if (!driveFileId) {
      const found = await kept
      // 이 앱이 올렸다고 확인되지 않는 파일은 연결한 것으로 보아, 앱에서 휴지통으로 옮기지 못하게 합니다.
      driveLinked = Boolean(linkTo) || found?.byApp === false
      driveFileId =
        linkTo || found?.id || (await uploadOriginal(file.name, doc.type === 'pdf' ? 'application/pdf' : 'text/markdown', file, doc.hash))
      await api('PUT', `${path}/original`, { driveFileId, linked: driveLinked })
    }
    for (const chunk of chunks) await api('PUT', `${path}/pages`, { pages: chunk })
    local.delete(doc.id)
    // 드라이브에서 받은 파일은 메모리에 있으므로 놓아 줍니다. 열 때 다시 받습니다. PC에서 고른 파일은 디스크에 있어 그대로 둡니다.
    if (linkTo && doc.file) URL.revokeObjectURL(doc.file)
    const address = linkTo ? '' : doc.file
    update(doc.id, (d) => ({ ...d, id: created.id, file: address, driveFileId, driveLinked, pages, mode, unsaved: false }))
    const early = docs.find((d) => d.id === created.id)?.tags ?? []
    if (early.length > 0) await api('POST', `${path}/tags`, { tags: early })
    if (preview) {
      previews.move(doc.id, created.id)
      void cache.write(created.id, preview.image)
      const { width, height } = preview
      // 그림은 없어도 되므로 저장 실패로 보지 않습니다.
      await toBase64(preview.image)
        .then((image) => api('PUT', `${path}/preview`, { image, width, height }))
        .catch(() => {})
    }
    return created.id
  }

  return {
    async list() {
      await ready()
      return docs
    },

    async add(added) {
      await ready()
      const ids = new Set(added.map((d) => d.id))
      const known = new Set(docs.map((d) => d.id))
      for (const id of ids) if (!known.has(id)) local.add(id)
      docs = sortByAddedAt([...added, ...docs.filter((d) => !ids.has(d.id))])
    },

    async persist(docId, input) {
      const doc = docs.find((d) => d.id === docId)
      if (!doc) throw new SaveError('failed')
      try {
        return await save(doc, input)
      } catch (error) {
        if (error instanceof ApiError && error.code === 'duplicate') {
          // 다른 창에서 같은 문서를 먼저 넣었습니다. 목록은 다음에 열 때 맞춰집니다.
          docs = docs.filter((d) => d.id !== docId)
          local.delete(docId)
          throw new SaveError('duplicate')
        }
        update(docId, (d) => ({ ...d, unsaved: true }))
        if (error instanceof SaveError) throw error
        if (error instanceof LoginRequiredError) throw new SaveError('login')
        if (error instanceof DriveError) throw new SaveError(error.reason)
        const known = error instanceof ApiError && (error.code === 'full' || error.code === 'too_long')
        throw new SaveError(known ? (error.code as 'full' | 'too_long') : 'failed')
      }
    },

    async loadPages(docId) {
      const doc = docs.find((d) => d.id === docId)
      if (!doc || doc.pages.length > 0) return doc?.pages ?? []
      const { pages } = await api<{ pages: string[] }>('GET', `documents/${docId}/pages`)
      if (keepsText(doc)) update(docId, (d) => ({ ...d, pages }))
      return pages
    },

    async search(query, signal) {
      try {
        const { hits } = await api<{ hits: (BodyHit & { id: string })[] }>('POST', 'search', { query }, signal)
        return new Map(hits.map(({ id, ...hit }) => [id, hit]))
      } catch (error) {
        if (error instanceof ApiError && error.code === 'daily_limit') return 'limit'
        throw error
      }
    },

    async remove(docId, withOriginal) {
      const doc = docs.find((d) => d.id === docId)
      let driveFileId = doc?.driveFileId ?? null
      if (!local.has(docId)) {
        try {
          driveFileId = (await api<{ driveFileId: string | null }>('DELETE', `documents/${docId}`)).driveFileId
        } catch (error) {
          // 다른 창에서 먼저 지웠습니다.
          if (!(error instanceof ApiError && error.status === 404)) throw error
        }
      }
      docs = docs.filter((d) => d.id !== docId)
      local.delete(docId)
      previews.remove(docId)
      void cache.remove(docId)
      forget(docId)
      if (!withOriginal || !driveFileId || doc?.driveLinked) return { originalTrashed: true }
      return trashOriginal(driveFileId).then(
        () => ({ originalTrashed: true }),
        () => ({ originalTrashed: false }),
      )
    },

    async openOriginal(doc) {
      if (doc.file) return doc.file
      if (!doc.driveFileId) throw new DriveError('failed')
      let entry = opened.get(doc.id)
      if (!entry) {
        const made = {
          size: 0,
          address: downloadOriginal(doc.driveFileId).then((blob) => {
            made.size = blob.size
            trimOpened()
            // 드라이브가 알려 준 형식을 믿지 않고 PDF로만 엽니다.
            return URL.createObjectURL(blob.slice(0, blob.size, 'application/pdf'))
          }),
        }
        entry = made
        // 실패는 기억하지 않아 다시 열어 볼 수 있습니다.
        made.address.catch(() => opened.delete(doc.id))
      }
      opened.delete(doc.id)
      opened.set(doc.id, entry)
      trimOpened()
      return entry.address
    },

    async addTags(docId: string, tags: Tag[]) {
      if (tags.length === 0) return
      if (local.has(docId)) return update(docId, (d) => ({ ...d, tags: mergeTags(d.tags, tags) }))
      const answer = await api<{ tags: Tag[] }>('POST', `documents/${docId}/tags`, { tags: mergeTags([], tags) })
      update(docId, (d) => ({ ...d, tags: answer.tags }))
    },

    async removeTag(docId, name) {
      if (!local.has(docId)) await api('DELETE', `documents/${docId}/tags`, { name })
      update(docId, (d) => ({ ...d, tags: d.tags.filter((t) => t.name !== name) }))
    },

    async saveAnalysis(docId, { pages, status, summary }, tags) {
      if (status === 'analyzing') return update(docId, (d) => ({ ...d, pages, status }))
      const answer = await api<{ tags: Tag[] }>('PUT', `documents/${docId}/analysis`, { status, tags, summary })
      update(docId, (d) => {
        // 주제를 아직 묻지 않았으면, 태그가 없는 문서의 글자에서 추천할 단어를 뽑아야 합니다. (RT-04)
        const keep = keepsText({ ...d, status }) || (!topics.asked && answer.tags.length === 0)
        return { ...d, pages: keep ? pages : [], status, summary, tags: answer.tags }
      })
    },

    getTopics: async () => topics,
    async markTopicsAsked() {
      topics = { ...topics, asked: true }
      await api('POST', 'topics', {})
    },
    async addTopics(names) {
      await api('POST', 'topics', { names })
      topics = { ...topics, names: [...new Set([...topics.names, ...names])] }
    },
    async showPreview(docId, { image }) {
      previews.set(docId, image)
      update(docId, (d) => ({ ...d, hasPreview: true }))
    },
    loadPreview: (docId) => previews.get(docId),
    packs: async () => packs,
    async organize(docIds) {
      const answer = await api<{ packs: BigPack[]; homes: Record<string, Home | null> }>('POST', 'packs', {
        docIds: docIds.filter((id) => !local.has(id)),
      })
      packs = answer.packs
      docs = docs.map((d) => (d.id in answer.homes ? { ...d, home: answer.homes[d.id] } : d))
    },
    async updatePack(packId, change) {
      await api('PUT', `packs/${packId}`, { ...change, ...(change.name === null && { name: '' }) })
      packs = packs.map((g) => (g.id === packId ? { ...g, ...change, locked: true } : g))
    },
    async pickHome(docId, name) {
      await api('PUT', `documents/${docId}/card`, { home: name })
      update(docId, (d) => ({ ...d, home: { name, why: 'manual' } }))
    },
    async pickTier(docId, tierPick) {
      await api('PUT', `documents/${docId}/card`, { tier: tierPick })
      update(docId, (d) => ({ ...d, tierPick }))
    },
  }
}
