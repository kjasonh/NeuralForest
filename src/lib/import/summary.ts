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
