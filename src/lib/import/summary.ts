import type { StopReason } from '@/lib/ai/queue'
import type { ExcludedFile, ExcludeReason } from './files'
import type { UnreadableReason } from './read'

export interface ImportResult {
  added: number
  duplicates: number
  excluded: ExcludedFile[]
  unreadable: { name: string; reason: UnreadableReason }[]
}

export interface Notice {
  tone: 'done' | 'warn'
  message: string
  details: string[]
}

const UNREADABLE_TEXT: Record<UnreadableReason, string> = {
  password: '암호가 걸려 있습니다',
  broken: '파일이 깨져 있습니다',
  empty: '빈 파일입니다',
}

/** 넣기가 끝났을 때의 알림입니다. 0개인 항목은 적지 않습니다. (PRD 8장) */
export function summarizeImport({ added, duplicates, excluded, unreadable }: ImportResult): Notice {
  const count = (reason: ExcludeReason) => excluded.filter((f) => f.reason === reason).length
  const parts: [number, string][] = [
    [added, `새 문서 ${added}개 추가`],
    [duplicates, `중복 ${duplicates}개 건너뜀`],
    [count('unsupported'), `지원하지 않는 파일 ${count('unsupported')}개 제외`],
    [count('too_large'), `20MB가 넘는 파일 ${count('too_large')}개 제외`],
    [count('too_many'), `30개를 넘은 파일 ${count('too_many')}개 제외`],
    [unreadable.length, `읽을 수 없는 파일 ${unreadable.length}개 제외`],
  ]
  return {
    tone: count('too_large') + count('too_many') + unreadable.length > 0 || added + duplicates === 0 ? 'warn' : 'done',
    message: parts
      .filter(([n]) => n > 0)
      .map(([, text]) => text)
      .join(', '),
    details: unreadable.map((f) => `${f.name}: ${UNREADABLE_TEXT[f.reason]}`),
  }
}

const STOP_TEXT: Record<StopReason, string> = {
  daily_limit: '오늘 쓸 수 있는 AI 분석을 모두 썼습니다. 간이 태그를 붙였습니다',
  ip_limit: '잠시 동안 AI 분석을 쉬고 있습니다. 남은 문서에는 간이 태그를 붙였습니다',
  region: '지금 접속한 지역에서는 AI 태그를 쓸 수 없습니다. 간이 태그를 붙였습니다',
  denied: '접근 키를 확인하지 못했습니다. 남은 문서에는 간이 태그를 붙였습니다',
}

/** AI 분석이 끝났을 때, 간이 태그로 바꾼 문서가 있으면 이유를 알립니다. (PRD 8장) */
export function summarizeAi({ failed, stop }: { failed: number; stop: StopReason | null }): Notice[] {
  const messages = [
    failed > 0 && `AI가 답하지 않아 문서 ${failed}개에 간이 태그를 붙였습니다`,
    stop && STOP_TEXT[stop],
  ].filter((message) => typeof message === 'string')
  return messages.map((message) => ({ tone: 'warn', message, details: [] }))
}
