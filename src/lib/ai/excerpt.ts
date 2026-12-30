/*
 * AI에 보낼 글자를 고릅니다. 책은 앞의 몇 쪽이 표지와 판권이라, 차례와 소개글을 찾아 함께 보냅니다. (AI-01)
 */

/** 차례와 소개글을 찾는 범위. 그 뒤는 본문입니다. */
const FRONT_PAGES = 40
const TOC_CHARS = 1_800
const INTRO_CHARS = 1_000

const TOC = /^[ \t]*(?:목[ \t]*차|차[ \t]*례|(?:table[ \t]+of[ \t]+)?contents)[ \t]*$/im
const INTRO =
  /^[ \t]*(?:머[ \t]*리[ \t]*말|머리글|서[ \t]*문|들어가며|들어가는 말|책을 펴내며|초[ \t]*록|요[ \t]*약|개[ \t]*요|abstract|preface|introduction|summary)[ \t]*$/im

/** 차례의 점선과 쪽 번호, 이어진 빈칸처럼 뜻이 없는 글자를 줄입니다. */
const squeeze = (text: string) =>
  text
    .replace(/(?:[.·…‥・][ \t]*){3,}\d*/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim()

/** 두 칸을 차지하는 글자가 끝에서 잘리면 버립니다. */
const cut = (text: string, length: number) => text.slice(0, Math.max(length, 0)).replace(/[\uD800-\uDBFF]$/, '')

export function chooseText(pages: string[], limit: number): string {
  const front = squeeze(pages.slice(0, FRONT_PAGES).join('\n'))
  const whole = pages.length > FRONT_PAGES ? squeeze(pages.join('\n')) : front
  if (whole.length <= limit) return whole

  const parts = [
    { at: front.search(TOC), length: TOC_CHARS },
    { at: front.search(INTRO), length: INTRO_CHARS },
  ]
    .filter(({ at }) => at >= 0)
    .sort((a, b) => a.at - b.at)
  // 나머지는 맨 앞에서 채웁니다. 제목과 첫 문단이 여기 있습니다.
  const head = limit - parts.reduce((sum, part) => sum + part.length + 1, 0)
  let text = cut(whole, head)
  let end = head
  for (const { at, length } of parts) {
    // 앞에서 이미 넣은 부분은 다시 넣지 않습니다.
    const from = Math.max(at, end)
    text += (from > end ? '\n' : '') + cut(whole.slice(from), length)
    end = from + length
  }
  return cut(text, limit).toWellFormed()
}
