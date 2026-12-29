import { useCallback, useEffect, useMemo, useReducer } from 'react'

/*
 * 문서 자료를 읽고 쓰는 코드는 모두 이 파일에 있습니다.
 * 지금은 메모리 안의 예시 자료로 흉내 내며, 나중에 실제 저장소로 바꿀 때 이 파일만 고치면 됩니다.
 */

export type TagKind = 'sample' | 'ai' | 'simple' | 'manual'
export type DocFormat = 'PDF' | 'MD'

export interface Tag {
  name: string
  kind: TagKind
}

export interface Doc {
  id: number
  title: string
  format: DocFormat
  body: string
  tags: Tag[]
  x: number
  y: number
  addedAt: number | null
  analyzing?: boolean
  unreadable?: boolean
}

export interface DocLink {
  source: number
  target: number
  shared: string[]
}

export interface RelatedDoc {
  doc: Doc
  shared: string[]
}

export interface ImportFile {
  name: string
  supported: boolean
}

export type ImportMode = 'ai' | 'simple'

export interface ToastData {
  id: number
  tone: 'done' | 'warn'
  message: string
}

export interface AnalysisState {
  total: number
  done: number
  queue: number[]
  message: string
}

export const TAG_KIND_LABEL: Record<TagKind, string> = {
  sample: '샘플 태그',
  ai: 'AI 태그',
  simple: '간이 태그',
  manual: '직접 붙인 태그',
}

export const TAG_KIND_ORDER: TagKind[] = ['sample', 'ai', 'simple', 'manual']

const sample = (names: string[]): Tag[] => names.map((name) => ({ name, kind: 'sample' }))

export const SAMPLE_DOCS: Doc[] = [
  {
    id: 1,
    title: '지도학습과 비지도학습 정리',
    format: 'MD',
    tags: sample(['기계학습', '통계']),
    x: -170,
    y: -110,
    addedAt: null,
    body: `정답이 붙은 자료로 배우는 방식을 지도학습, 정답 없이 자료의 생김새만 보고 묶는 방식을 비지도학습이라 한다.

## 지도학습
집값을 숫자로 맞히거나 스팸 메일을 가려내는 일이 여기에 든다. 입력과 정답이 짝으로 있어야 하고, 정답을 만드는 데 품이 든다.

## 비지도학습
고객을 비슷한 무리로 나누는 일처럼 정답이 없는 문제에 쓴다. 결과가 쓸모 있는지는 사람이 직접 살펴봐야 한다.`,
  },
  {
    id: 2,
    title: '신경망 기초 강의 노트',
    format: 'PDF',
    tags: sample(['기계학습']),
    x: -360,
    y: -190,
    addedAt: null,
    body: `신경망은 숫자를 받아 간단한 계산을 겹겹이 쌓아 결과를 내는 모형이다. 각 층은 앞 층의 값에 가중치를 곱해 더한 뒤, 비선형 함수를 한 번 통과시킨다.

## 학습 과정
처음에는 가중치를 무작위로 두고, 예측과 정답의 차이를 줄이는 방향으로 조금씩 고친다. 이 과정을 여러 번 되풀이하면 오차가 점점 줄어든다.

## 메모
층을 깊게 쌓으면 표현력은 늘지만 학습이 어려워진다. 과적합을 막으려면 검증용 자료를 따로 떼어 두어야 한다.`,
  },
  {
    id: 3,
    title: '문장을 숫자로 바꾸는 방법',
    format: 'MD',
    tags: sample(['자연어처리', '기계학습']),
    x: -230,
    y: -270,
    addedAt: null,
    body: `컴퓨터는 글자를 직접 계산하지 못하므로 문장을 숫자 묶음으로 바꿔야 한다. 가장 단순한 방법은 단어마다 번호를 붙이고, 문장에 그 단어가 몇 번 나왔는지 세는 것이다.

## 한계
이 방법은 단어의 순서와 뜻을 담지 못한다. 그래서 비슷한 뜻의 단어를 가까운 숫자 묶음으로 옮기는 방법이 쓰인다.`,
  },
  {
    id: 4,
    title: '한국어 형태소 분석 메모',
    format: 'MD',
    tags: sample(['자연어처리']),
    x: -50,
    y: -300,
    addedAt: null,
    body: `한국어는 조사와 어미가 붙어 같은 말도 모양이 자주 바뀐다. 그래서 문장을 뜻이 있는 가장 작은 조각으로 나누는 형태소 분석이 먼저 필요하다.

## 해 볼 일
- 같은 문장을 여러 분석기로 나눠 보고 결과를 비교한다
- 띄어쓰기가 틀린 문장에서 결과가 얼마나 흔들리는지 본다
- 새로 생긴 말이 잘 나뉘는지 확인한다`,
  },
  {
    id: 5,
    title: '회귀분석 한 장 요약',
    format: 'PDF',
    tags: sample(['통계']),
    x: -250,
    y: 40,
    addedAt: null,
    body: `회귀분석은 한 값이 다른 값에 따라 어떻게 달라지는지를 직선이나 곡선으로 나타내는 방법이다. 기울기는 설명하는 값이 한 단위 늘 때 결과가 얼마나 달라지는지를 말해 준다.

## 확인할 것
- 점들이 직선 근처에 모여 있는지 그림으로 먼저 본다
- 남은 오차가 한쪽으로 치우치지 않았는지 살핀다
- 관계가 있다고 해서 원인이라고 말할 수는 없다`,
  },
  {
    id: 6,
    title: '표본 크기 정하는 법',
    format: 'MD',
    tags: sample(['통계', '실험설계']),
    x: -120,
    y: 130,
    addedAt: null,
    body: `표본이 너무 작으면 차이가 있어도 놓치고, 너무 크면 시간과 비용이 낭비된다. 그래서 자료를 모으기 전에 필요한 표본 크기를 먼저 정한다.

## 정할 때 필요한 것
찾고 싶은 차이의 크기, 자료가 흩어진 정도, 틀려도 괜찮다고 보는 확률이 필요하다. 이 세 가지를 정하면 계산으로 대략의 표본 크기를 얻을 수 있다.`,
  },
  {
    id: 7,
    title: '설문 문항을 만들 때 주의할 점',
    format: 'MD',
    tags: sample(['실험설계']),
    x: 50,
    y: 210,
    addedAt: null,
    body: `설문은 문항이 어떻게 쓰였는지에 따라 답이 달라진다. 한 문항에 질문을 두 개 넣으면 응답자가 어느 쪽에 답했는지 알 수 없다.

## 점검 목록
- 한 문항에는 하나만 묻는다
- 답을 유도하는 말투를 피한다
- 선택지가 서로 겹치지 않는지 본다
- 소수의 사람에게 먼저 풀어 보게 한다`,
  },
  {
    id: 8,
    title: '선행연구 찾는 순서',
    format: 'MD',
    tags: sample(['문헌조사', '논문작성']),
    x: 390,
    y: 20,
    addedAt: null,
    body: `먼저 주제를 한 문장으로 적고, 거기서 핵심 단어를 서너 개 뽑는다. 그 단어를 바꿔 가며 검색하면 빠뜨리는 글이 줄어든다.

## 순서
1. 최근 개관 논문을 한두 편 찾아 전체 흐름을 읽는다
2. 개관 논문의 참고문헌에서 자주 나오는 글을 고른다
3. 고른 글의 초록만 먼저 읽고 필요한 것만 본문을 읽는다`,
  },
  {
    id: 9,
    title: '서론 쓰는 법',
    format: 'PDF',
    tags: sample(['논문작성']),
    x: 370,
    y: 170,
    addedAt: null,
    body: `서론은 독자에게 왜 이 연구가 필요한지 설득하는 부분이다. 넓은 배경에서 시작해 점점 좁혀 가며, 마지막에 이 글이 무엇을 하는지 분명히 적는다.

## 흐름
배경을 한두 문단 쓰고, 아직 풀리지 않은 문제를 짚은 다음, 이 글의 목적과 방법을 짧게 밝힌다. 결과를 미리 길게 쓰지는 않는다.`,
  },
  {
    id: 10,
    title: '논문 읽기 기록 양식',
    format: 'MD',
    tags: sample(['문헌조사', '학습법']),
    x: 310,
    y: -120,
    addedAt: null,
    body: `읽은 논문마다 같은 칸을 채워 두면 나중에 비교하기 쉽다. 길게 쓰기보다 한두 줄로 적는 것이 오래 간다.

## 칸
- 한 줄 요약
- 연구 질문
- 쓴 방법
- 내 연구와 이어지는 점
- 믿기 어려운 점`,
  },
  {
    id: 11,
    title: '간격을 두고 복습하는 이유',
    format: 'PDF',
    tags: sample(['학습법', '인지심리']),
    x: 180,
    y: -30,
    addedAt: null,
    body: `배운 내용은 시간이 지나면 잊히지만, 잊을 때쯤 다시 떠올리면 더 오래 남는다고 알려져 있다. 그래서 복습은 한꺼번에 하기보다 간격을 벌려 나누어 하는 편이 좋다.

## 실천
처음 배운 날, 다음 날, 그다음 주처럼 간격을 점점 넓힌다. 읽기만 하지 말고 책을 덮고 떠올려 보는 시간을 넣는다.`,
  },
  {
    id: 12,
    title: '기억 실험 결과 정리',
    format: 'MD',
    tags: sample(['인지심리', '실험설계', '통계']),
    x: 0,
    y: 40,
    addedAt: null,
    body: `단어 20개를 외울 때 복습 간격이 기억에 영향을 주는지 살펴본 연습용 정리다. 숫자는 보여 주려고 만든 예시다.

## 방법
참가자를 두 집단으로 나눴다. 한 집단은 하루에 세 번, 다른 집단은 사흘 동안 하루에 한 번 복습했다. 일주일 뒤 기억나는 단어를 적게 했다.

## 결과
- 몰아서 복습한 집단: 평균 9개
- 나눠서 복습한 집단: 평균 13개

## 해석할 때 주의할 점
표본이 작으면 우연한 차이일 수 있다. 다음에는 표본 크기를 먼저 정하고, 단어의 난이도도 두 집단에서 같게 맞춘다.`,
  },
  {
    id: 13,
    title: '손글씨 강의 필기 (스캔)',
    format: 'PDF',
    tags: [],
    x: 270,
    y: -290,
    addedAt: null,
    body: '',
    unreadable: true,
  },
]

interface IncomingTemplate {
  title: string
  format: DocFormat
  body: string
  aiTags: string[]
  simpleTags: string[]
  x: number
  y: number
}

const INCOMING: IncomingTemplate[] = [
  {
    title: '표본 추출 방법 비교',
    format: 'PDF',
    aiTags: ['통계', '실험설계'],
    simpleTags: ['실험설계'],
    x: -300,
    y: 170,
    body: `전체 집단에서 일부만 뽑아 조사할 때 어떻게 뽑느냐에 따라 결과가 달라진다. 무작위로 뽑으면 치우침이 줄고, 집단을 나눈 뒤 각각에서 뽑으면 작은 집단도 빠지지 않는다.

## 비교
- 단순 무작위: 가장 간단하지만 작은 집단이 빠질 수 있다
- 층화 추출: 집단별로 나눠 뽑아 대표성을 높인다
- 편의 추출: 쉽지만 결과를 일반화하기 어렵다`,
  },
  {
    title: '주의력과 학습 환경',
    format: 'MD',
    aiTags: ['인지심리', '학습법'],
    simpleTags: ['인지심리'],
    x: 210,
    y: 110,
    body: `공부하는 장소의 소음, 알림, 책상 위 물건이 주의력에 영향을 준다는 점을 정리한 메모다. 같은 시간을 앉아 있어도 방해가 적으면 더 많이 남는다.

## 해 볼 일
- 공부할 때 휴대전화를 다른 방에 둔다
- 한 번에 한 가지 과제만 펼친다
- 집중이 끊기는 순간을 적어 두고 원인을 찾는다`,
  },
  {
    title: '언어모델로 강의 녹음 옮겨 적기',
    format: 'MD',
    aiTags: ['자연어처리', '음성인식'],
    simpleTags: ['자연어처리'],
    x: 60,
    y: -200,
    body: `강의 녹음을 글로 옮길 때 음성인식과 언어모델을 함께 쓰는 방법을 적은 메모다. 음성인식이 먼저 소리를 글자로 바꾸고, 언어모델이 틀린 단어와 띄어쓰기를 다듬는다.

## 확인할 것
전문 용어가 잘 옮겨졌는지, 말이 겹치는 부분이 빠지지 않았는지 사람이 한 번은 훑어봐야 한다.`,
  },
]

export const IMPORT_FILES: ImportFile[] = [
  { name: '표본 추출 방법 비교.pdf', supported: true },
  { name: '주의력과 학습 환경.md', supported: true },
  { name: '언어모델로 강의 녹음 옮겨 적기.md', supported: true },
  { name: '회귀분석 한 장 요약 (1).pdf', supported: true },
  { name: '발표자료.pptx', supported: false },
  { name: '실험 사진.jpg', supported: false },
]

const normalizeTitle = (fileName: string) =>
  fileName
    .replace(/\.(pdf|md)$/i, '')
    .replace(/\s*\(\d+\)$/, '')
    .trim()

export const plainText = (markdown: string) =>
  markdown
    .replace(/^#+\s*/gm, '')
    .replace(/^\s*(?:[-*]|\d+\.)\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()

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

export function getRelated(docs: Doc[], docId: number, limit = 5): RelatedDoc[] {
  const current = docs.find((d) => d.id === docId)
  if (!current) return []
  const names = new Set(current.tags.map((t) => t.name))
  return docs
    .filter((d) => d.id !== docId)
    .map((doc) => ({ doc, shared: doc.tags.map((t) => t.name).filter((n) => names.has(n)) }))
    .filter((r) => r.shared.length > 0)
    .sort((a, b) => b.shared.length - a.shared.length || a.doc.id - b.doc.id)
    .slice(0, limit)
}

export function getTagCounts(docs: Doc[]): { name: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const doc of [...docs].sort((a, b) => a.id - b.id)) {
    for (const tag of doc.tags) counts.set(tag.name, (counts.get(tag.name) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
}

export function filterDocs(docs: Doc[], query: string, selectedTags: string[]): Doc[] {
  const q = query.trim().toLowerCase()
  return docs.filter((doc) => {
    if (!selectedTags.every((name) => doc.tags.some((t) => t.name === name))) return false
    if (!q) return true
    return (
      doc.title.toLowerCase().includes(q) ||
      doc.tags.some((t) => t.name.toLowerCase().includes(q)) ||
      plainText(doc.body).toLowerCase().includes(q)
    )
  })
}

export interface Snippet {
  before: string
  match: string
  after: string
}

export function findSnippet(doc: Doc, query: string): Snippet | null {
  const q = query.trim().toLowerCase()
  if (!q || !doc.body) return null
  const text = plainText(doc.body)
  const index = text.toLowerCase().indexOf(q)
  if (index < 0) return null
  const start = Math.max(0, index - 14)
  const end = Math.min(text.length, index + q.length + 28)
  return {
    before: (start > 0 ? '…' : '') + text.slice(start, index),
    match: text.slice(index, index + q.length),
    after: text.slice(index + q.length, end) + (end < text.length ? '…' : ''),
  }
}

export function formatAddedAt(doc: Doc): string {
  if (doc.addedAt === null) return '처음부터 있는 샘플'
  const date = new Date(doc.addedAt)
  const time = date.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })
  return `${date.getMonth() + 1}월 ${date.getDate()}일 ${time}`
}

interface StoreState {
  docs: Doc[]
  analysis: AnalysisState | null
  toast: ToastData | null
}

type StoreAction =
  | { type: 'import'; mode: ImportMode; now: number }
  | { type: 'finish-one' }
  | { type: 'remove-tag'; docId: number; name: string }
  | { type: 'add-tags'; docId: number; names: string[] }
  | { type: 'dismiss-toast' }

const initialState: StoreState = { docs: SAMPLE_DOCS, analysis: null, toast: null }

function reducer(state: StoreState, action: StoreAction): StoreState {
  switch (action.type) {
    case 'import': {
      const supported = IMPORT_FILES.filter((f) => f.supported)
      const unsupportedCount = IMPORT_FILES.length - supported.length
      const known = new Set(state.docs.map((d) => d.title))
      const fresh: IncomingTemplate[] = []
      let duplicates = 0
      for (const file of supported) {
        const title = normalizeTitle(file.name)
        const template = INCOMING.find((t) => t.title === title)
        if (!template || known.has(title)) {
          duplicates++
        } else {
          known.add(title)
          fresh.push(template)
        }
      }
      const message = `새 문서 ${fresh.length}개 추가, 중복 ${duplicates}개 건너뜀, 지원하지 않는 파일 ${unsupportedCount}개 제외`
      const toast: ToastData = { id: action.now, tone: 'done', message }
      if (fresh.length === 0) return { ...state, toast }

      const useAi = action.mode === 'ai'
      let nextId = Math.max(...state.docs.map((d) => d.id)) + 1
      const added: Doc[] = fresh.map((t) => ({
        id: nextId++,
        title: t.title,
        format: t.format,
        body: t.body,
        tags: useAi ? [] : t.simpleTags.map((name) => ({ name, kind: 'simple' as const })),
        x: t.x,
        y: t.y,
        addedAt: action.now,
        analyzing: useAi,
      }))
      const docs = [...added.slice().reverse(), ...state.docs]
      if (!useAi) return { ...state, docs, toast }
      return {
        docs,
        toast: null,
        analysis: { total: added.length, done: 0, queue: added.map((d) => d.id), message },
      }
    }
    case 'finish-one': {
      const { analysis } = state
      if (!analysis || analysis.queue.length === 0) return state
      const [id, ...rest] = analysis.queue
      const target = state.docs.find((d) => d.id === id)
      const template = INCOMING.find((t) => t.title === target?.title)
      const docs = state.docs.map((d) =>
        d.id === id
          ? {
              ...d,
              analyzing: false,
              tags: (template?.aiTags ?? []).map((name) => ({ name, kind: 'ai' as const })),
            }
          : d,
      )
      if (rest.length === 0) {
        return { docs, analysis: null, toast: { id: Date.now(), tone: 'done', message: analysis.message } }
      }
      return { ...state, docs, analysis: { ...analysis, done: analysis.done + 1, queue: rest } }
    }
    case 'remove-tag':
      return {
        ...state,
        docs: state.docs.map((d) =>
          d.id === action.docId ? { ...d, tags: d.tags.filter((t) => t.name !== action.name) } : d,
        ),
      }
    case 'add-tags':
      return {
        ...state,
        docs: state.docs.map((d) => {
          if (d.id !== action.docId) return d
          const existing = new Set(d.tags.map((t) => t.name))
          const added: Tag[] = []
          for (const name of action.names) {
            if (existing.has(name)) continue
            existing.add(name)
            added.push({ name, kind: 'manual' })
          }
          return { ...d, tags: [...d.tags, ...added] }
        }),
      }
    case 'dismiss-toast':
      return { ...state, toast: null }
  }
}

export function useDocumentStore() {
  const [state, dispatch] = useReducer(reducer, initialState)

  const hasPending = state.analysis !== null && state.analysis.queue.length > 0
  const doneCount = state.analysis?.done
  useEffect(() => {
    if (!hasPending) return
    const timer = window.setTimeout(() => dispatch({ type: 'finish-one' }), 1800)
    return () => window.clearTimeout(timer)
  }, [hasPending, doneCount])

  const links = useMemo(() => buildLinks(state.docs), [state.docs])

  const importDocuments = useCallback(
    (mode: ImportMode) => dispatch({ type: 'import', mode, now: Date.now() }),
    [],
  )
  const removeTag = useCallback(
    (docId: number, name: string) => dispatch({ type: 'remove-tag', docId, name }),
    [],
  )
  const addTags = useCallback((docId: number, raw: string) => {
    const names = raw
      .split(',')
      .map((s) => s.trim().replace(/^#/, '').slice(0, 20))
      .filter(Boolean)
    if (names.length > 0) dispatch({ type: 'add-tags', docId, names })
  }, [])
  const dismissToast = useCallback(() => dispatch({ type: 'dismiss-toast' }), [])

  return {
    docs: state.docs,
    links,
    analysis: state.analysis,
    toast: state.toast,
    importDocuments,
    removeTag,
    addTags,
    dismissToast,
  }
}
