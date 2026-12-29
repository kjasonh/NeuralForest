import type { Doc, TagSource } from './types'

/*
 * 문서 넣기를 흉내 내는 자료입니다. 실제 파일은 읽지 않습니다.
 * 페이즈 4에서 실제 파일 읽기로, 페이즈 5에서 제미나이로 바꾸면서 지웁니다.
 */

export type ImportMode = Exclude<TagSource, 'manual'>

export interface ImportFile {
  name: string
  supported: boolean
}

interface Template {
  id: string
  title: string
  body: string
  aiTags: string[]
  ruleTags: string[]
}

const INCOMING: Template[] = [
  {
    id: 'demo-1',
    title: '표본 추출 방법 비교',
    aiTags: ['통계', '실험설계'],
    ruleTags: ['실험설계'],
    body: `전체 집단에서 일부만 뽑아 조사할 때 어떻게 뽑느냐에 따라 결과가 달라진다. 무작위로 뽑으면 치우침이 줄고, 집단을 나눈 뒤 각각에서 뽑으면 작은 집단도 빠지지 않는다.

## 비교
- 단순 무작위: 가장 간단하지만 작은 집단이 빠질 수 있다
- 층화 추출: 집단별로 나눠 뽑아 대표성을 높인다
- 편의 추출: 쉽지만 결과를 일반화하기 어렵다`,
  },
  {
    id: 'demo-2',
    title: '주의력과 학습 환경',
    aiTags: ['인지심리', '학습법'],
    ruleTags: ['인지심리'],
    body: `공부하는 장소의 소음, 알림, 책상 위 물건이 주의력에 영향을 준다는 점을 정리한 메모다. 같은 시간을 앉아 있어도 방해가 적으면 더 많이 남는다.

## 해 볼 일
- 공부할 때 휴대전화를 다른 방에 둔다
- 한 번에 한 가지 과제만 펼친다
- 집중이 끊기는 순간을 적어 두고 원인을 찾는다`,
  },
  {
    id: 'demo-3',
    title: '언어모델로 강의 녹음 옮겨 적기',
    aiTags: ['자연어처리', '음성인식'],
    ruleTags: ['자연어처리'],
    body: `강의 녹음을 글로 옮길 때 음성인식과 언어모델을 함께 쓰는 방법을 적은 메모다. 음성인식이 먼저 소리를 글자로 바꾸고, 언어모델이 틀린 단어와 띄어쓰기를 다듬는다.

## 확인할 것
전문 용어가 잘 옮겨졌는지, 말이 겹치는 부분이 빠지지 않았는지 사람이 한 번은 훑어봐야 한다.`,
  },
]

export const IMPORT_FILES: ImportFile[] = [
  { name: '표본 추출 방법 비교.md', supported: true },
  { name: '주의력과 학습 환경.md', supported: true },
  { name: '언어모델로 강의 녹음 옮겨 적기.md', supported: true },
  { name: '회귀분석 한 장 요약 (1).pdf', supported: true },
  { name: '발표자료.pptx', supported: false },
  { name: '실험 사진.jpg', supported: false },
]

const titleOf = (fileName: string) =>
  fileName
    .replace(/\.(pdf|md)$/i, '')
    .replace(/\s*\(\d+\)$/, '')
    .trim()

export interface DemoImport {
  docs: Doc[]
  message: string
}

export function planDemoImport(existing: Doc[], mode: ImportMode, now: number): DemoImport {
  const supported = IMPORT_FILES.filter((f) => f.supported)
  const known = new Set(existing.map((d) => d.title))
  const fresh = supported.flatMap((file) => {
    const title = titleOf(file.name)
    const template = INCOMING.find((t) => t.title === title)
    return template && !known.has(title) ? [template] : []
  })
  return {
    docs: fresh.map((t, i) => ({
      id: t.id,
      title: t.title,
      type: 'md',
      file: '',
      hash: t.id,
      addedAt: new Date(now + i).toISOString(),
      status: mode === 'ai' ? 'analyzing' : 'done',
      tags: mode === 'ai' ? [] : t.ruleTags.map((name) => ({ name, source: 'rule' })),
      pages: [t.body],
    })),
    message: `새 문서 ${fresh.length}개 추가, 중복 ${supported.length - fresh.length}개 건너뜀, 지원하지 않는 파일 ${IMPORT_FILES.length - supported.length}개 제외`,
  }
}

export const demoAiTags = (docId: string): string[] =>
  INCOMING.find((t) => t.id === docId)?.aiTags ?? []
