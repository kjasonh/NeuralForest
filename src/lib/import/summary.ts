import type { StopReason } from '@/lib/ai/queue'
import type { SaveFailure } from '@/lib/documents/store'
import { MAX_FILE_MB, type ExcludedFile, type ExcludeReason } from './files'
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
  drive: '구글 드라이브에서 받지 못했습니다',
  disconnected: '구글 드라이브 연결이 끊겼습니다. 다시 로그인해 주세요',
}

/** 넣기가 끝났을 때의 알림입니다. 0개인 항목은 적지 않습니다. (PRD 8장) */
export function summarizeImport({ added, duplicates: same, excluded, unreadable }: ImportResult): Notice {
  const count = (reason: ExcludeReason) => excluded.filter((f) => f.reason === reason).length
  const duplicates = same + count('duplicate')
  const parts: [number, string][] = [
    [added, `새 문서 ${added}개 추가`],
    [duplicates, `중복 ${duplicates}개 건너뜀`],
    [count('unsupported'), `지원하지 않는 파일 ${count('unsupported')}개 제외`],
    [count('too_large'), `${MAX_FILE_MB}MB가 넘는 파일 ${count('too_large')}개 제외`],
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

const SAVE_TEXT: Record<SaveFailure, string> = {
  disconnected: '구글 드라이브 연결이 끊겼습니다. 다시 로그인한 뒤 넣어 주세요',
  login: '로그인이 끝났습니다. 다시 로그인한 뒤 넣어 주세요',
  full: '보관함에 더 저장할 자리가 없습니다',
  too_long: '글자가 너무 많아 저장할 수 없는 문서입니다',
  failed: '',
  duplicate: '',
}

/** 저장하지 못한 문서가 있을 때의 알림입니다. (PRD 8장) */
export function summarizeUnsaved(jobs: { reason: SaveFailure }[]): Notice {
  return {
    tone: 'warn',
    message: `문서 ${jobs.length}개를 저장하지 못했습니다`,
    details: [...new Set(jobs.map((job) => SAVE_TEXT[job.reason]))].filter(Boolean),
  }
}

/** 저장은 됐지만 태그를 저장하지 못한 문서가 있을 때의 알림입니다. */
export const summarizeInterrupted = (count: number): Notice => ({
  tone: 'warn',
  message: `문서 ${count}개의 분석을 끝내지 못했습니다. 앱을 다시 열면 이어서 합니다`,
  details: [],
})

const STOP_TEXT: Record<StopReason, string> = {
  daily_limit: '오늘 쓸 수 있는 AI 분석을 모두 썼습니다. 간이 태그를 붙였습니다',
  ip_limit: '잠시 동안 AI 분석을 쉬고 있습니다. 남은 문서에는 간이 태그를 붙였습니다',
  region: '지금 접속한 지역에서는 AI 태그를 쓸 수 없습니다. 간이 태그를 붙였습니다',
  denied: '로그인을 확인하지 못했습니다. 남은 문서에는 간이 태그를 붙였습니다',
}

/** AI 분석이 끝났을 때, 간이 태그로 바꾼 문서가 있으면 이유를 알립니다. (PRD 8장) */
export function summarizeAi({ failed, stop }: { failed: number; stop: StopReason | null }): Notice[] {
  const messages = [
    failed > 0 && `AI가 답하지 않아 문서 ${failed}개에 간이 태그를 붙였습니다`,
    stop && STOP_TEXT[stop],
  ].filter((message) => typeof message === 'string')
  return messages.map((message) => ({ tone: 'warn', message, details: [] }))
}
