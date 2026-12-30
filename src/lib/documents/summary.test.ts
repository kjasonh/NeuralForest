import { describe, expect, it } from 'vitest'
import { checkSummary, firstSentence, MAX_SUMMARY } from './summary'

describe('한 줄 설명', () => {
  it('제목 줄을 건너뛰고 본문의 첫 문장을 쓴다', () => {
    expect(firstSentence(['# 제목\n\n**표본**이 작으면 흔들린다. 그래서 먼저 정한다.'])).toBe('표본이 작으면 흔들린다.')
    expect(firstSentence(['', '  ', '- 둘째 쪽부터 글이 있다'])).toBe('둘째 쪽부터 글이 있다')
    expect(firstSentence(['# 제목뿐'])).toBe('제목뿐')
    expect(firstSentence([''])).toBe('')
    // PDF는 제목이 본문의 첫 줄로 이어져 나옵니다.
    expect(firstSentence(['회귀 요약 기울기는 변화량이다. 끝'], 'done', '회귀 요약')).toBe('기울기는 변화량이다.')
  })

  it('길면 말줄임표를 붙여 40자로 줄이고, 스캔 문서는 정한 문구를 쓴다', () => {
    const long = firstSentence(['가'.repeat(100)])
    expect([...long]).toHaveLength(MAX_SUMMARY)
    expect(long.endsWith('…')).toBe(true)
    expect(firstSentence([], 'no_text')).toBe('글자를 읽을 수 없는 스캔 문서입니다.')
  })

  it('AI의 설명에서 보이지 않는 글자를 뺀다', () => {
    expect(checkSummary('기울기\u202e 요약\n')).toBe('기울기 요약')
  })
})
