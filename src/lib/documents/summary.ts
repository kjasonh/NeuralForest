import type { DocStatus } from './types'
import { plainText } from './rules'

/** 카드에 두 줄로 들어가는 길이입니다. */
export const MAX_SUMMARY = 40

const SCANNED = '글자를 읽을 수 없는 스캔 문서입니다.'

/** AI를 쓰지 않았거나 AI의 설명을 쓸 수 없을 때 본문의 첫 문장으로 만듭니다. */
export function firstSentence(pages: string[], status: DocStatus = 'done', title = ''): string {
  if (status === 'no_text') return SCANNED
  const page = pages.find((text) => text.trim()) ?? ''
  // 제목은 카드 위쪽에 이미 있으므로 되도록 건너뜁니다.
  const lines = page.slice(0, 5_000).split('\n')
  const body = lines.filter((line) => !/^#+\s/.test(line)).join('\n')
  const text = plainText(body.trim() ? body : page.slice(0, 5_000)).replace(/[*_`>|]+/g, '')
  const start = title && text.length > title.length && text.startsWith(title) ? title.length : 0
  const sentence = text
    .slice(start)
    .trim()
    .split(/(?<=[.!?。])\s/)[0].trim()
  const letters = [...sentence]
  return letters.length > MAX_SUMMARY ? `${letters.slice(0, MAX_SUMMARY - 1).join('').trimEnd()}…` : sentence
}

/** AI가 준 설명을 확인합니다. 비었거나 너무 길면 null입니다. (AI-05) */
export function checkSummary(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.normalize('NFC').replace(/[\s\p{C}]+/gu, ' ').trim()
  return text && [...text].length <= MAX_SUMMARY ? text : null
}
