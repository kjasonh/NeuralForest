/*
 * 간이 태그입니다. 브라우저 안에서만 계산하며 새 태그를 저절로 만들지 않습니다. (PRD 7-3)
 */

export const MAX_AUTO_TAGS = 3
const MIN_COUNT = 3
// 문서가 이보다 적으면 모든 문서에 나오는 단어도 좋은 주제입니다.
const FEW_DOCS = 6

const isLatin = (char: string | undefined) => char !== undefined && /[\p{Script=Latin}\d]/u.test(char)
const flatten = (text: string) => text.toLowerCase().replace(/\s+/g, ' ')

/** 영문 태그는 낱말 단위로 셉니다. "AI"가 "said" 안에서 세어지지 않게 하기 위해서입니다. */
function countIn(text: string, word: string, limit = Infinity): number {
  let count = 0
  for (let at = text.indexOf(word); at >= 0 && count < limit; at = text.indexOf(word, at + word.length)) {
    const cutsWord =
      (isLatin(word[0]) && isLatin(text[at - 1])) || (isLatin(word.at(-1)) && isLatin(text[at + word.length]))
    if (!cutsWord) count++
  }
  return count
}

/**
 * 파일 이름에 있거나 본문에 3번 이상 나온 태그를 최대 3개 고릅니다. (RT-01, RT-02, RT-03)
 * 파일 이름에 나온 태그가 먼저고, 그다음은 본문에 많이 나온 순서입니다.
 */
export function matchRuleTags(title: string, pages: string[], candidates: string[], limit = MAX_AUTO_TAGS): string[] {
  const flatTitle = flatten(title)
  const body = flatten(pages.join('\n'))
  return [...new Set(candidates)]
    .filter((name) => [...name].length > 1)
    .map((name) => {
      const word = flatten(name)
      return { name, inTitle: countIn(flatTitle, word, 1) > 0, count: countIn(body, word) }
    })
    .filter((c) => c.inTitle || c.count >= MIN_COUNT)
    .sort((a, b) => Number(b.inTitle) - Number(a.inTitle) || b.count - a.count)
    .slice(0, limit)
    .map((c) => c.name)
}

const PARTICLES =
  '으로부터 에서부터 이라는 이라고 에서는 에게서 으로는 으로써 으로서 이라 라는 라고 에서 에게 에는 에도 으로 까지 부터 보다 처럼 마다 이나 이며 이고 이다 하고 와의 과의 로서 로써 로는 만을 은 는 이 가 을 를 의 에 로 와 과 도 만 나 며'.split(
    ' ',
  )

const STOPWORDS = new Set(
  `그리고 그러나 하지만 그래서 따라서 또한 또는 때문 때문에 경우 다음 대한 대해 대하여 위해 위한 통해 통한 의해 의한 있는 없는 같은 다른 모든 어떤 이런 그런 이것 그것 여기 우리 자신 하나 가지 정도 이상 이하 이후 이전 사이 먼저 나중 가장 매우 아주 다시 함께 서로 각각 모두 바로 지금 오늘 처음 마지막 정리 내용 부분 방법 문서 자료 노트 강의 메모 요약 버전 그림 예시 참고 페이지 제목 번호 것 수 등 및
the and for that with this from are was were not but you your have has had can will would should could may might must which when where what who how why than then them they their there these those into onto over under about after before between through because also only just more most some any all each every other another such same very much many few one two three first second last next new used use using uses see get got let make made like well been being its it's our his her him she out off per via etc e.g i.e fig figure table chapter section page pages example examples edition version student ver part note notes pdf http https www com org doi isbn copyright reserved rights
number numbers time times way ways thing things people result results value values case cases problem problems point points order set sets line lines
does did doing done don't here both either neither while until since however therefore thus hence given following shown show shows called call within without upon against during above below again further once own too now if of in on at to is as by an or be we so no do my me he up us`.split(
    /\s+/,
  ),
)

interface Token {
  word: string
  weight: number
}

/** 조사를 뗀 모양이 다른 곳에서도 쓰였을 때만 뗍니다. "고양이"가 "고양"이 되지 않게 하기 위해서입니다. */
function toStem(word: string, forms: Map<string, Set<string>>): string {
  for (const particle of PARTICLES) {
    const stem = word.slice(0, -particle.length)
    if (word.endsWith(particle) && stem.length >= 2 && (forms.get(stem)?.size ?? 0) >= 2) return stem
  }
  return word
}

const looksLikeVerb = (word: string) =>
  /(다|하는|하여|하고|하면|하지|해서|되는|되어|되고|된다|한다|있는|없는|이며|지만|면서|려면|도록|거나|어서|아서|으면|습니다)$/.test(word)

/** 파일 이름과 본문에 자주 나온 단어를 많은 순서로 고릅니다. (RT-04) */
export function suggestTopics(docs: { title: string; pages: string[] }[], limit = 10): string[] {
  // 아주 긴 책도 앞부분이면 주제를 알 수 있습니다.
  const heads = docs.map(({ title, pages }) => ({ title, body: pages.join('\n').slice(0, 100_000) }))
  const perDoc = heads.map(({ title, body }): Token[] => {
    const split = (text: string, weight: number) =>
      (text.toLowerCase().match(/[가-힣]{2,}|[a-z][a-z'’-]{2,}/g) ?? []).map((word) => ({ word, weight }))
    return [...split(title, 5), ...split(body, 1)]
  })

  // 조사를 뗀 모양마다 어떤 꼴로 쓰였는지 모읍니다.
  const forms = new Map<string, Set<string>>()
  for (const word of new Set(perDoc.flatMap((tokens) => tokens.map((t) => t.word)))) {
    if (!/[가-힣]/.test(word)) continue
    for (const particle of ['', ...PARTICLES]) {
      const stem = particle ? word.slice(0, -particle.length) : word
      if (!word.endsWith(particle) || stem.length < 2) continue
      if (!forms.has(stem)) forms.set(stem, new Set())
      forms.get(stem)!.add(particle)
    }
  }

  // 긴 문서 하나가 목록을 다 차지하지 않도록, 문서마다 비중으로 바꿔 더합니다.
  const scores = new Map<string, number>()
  const spread = new Map<string, number>()
  for (const tokens of perDoc) {
    const counts = new Map<string, number>()
    for (const { word, weight } of tokens) {
      const stem = toStem(word, forms)
      if (STOPWORDS.has(stem) || STOPWORDS.has(word) || looksLikeVerb(stem)) continue
      counts.set(stem, (counts.get(stem) ?? 0) + weight)
    }
    const top = Math.max(1, ...counts.values())
    for (const [word, count] of counts) {
      scores.set(word, (scores.get(word) ?? 0) + count / top)
      if (count >= MIN_COUNT) spread.set(word, (spread.get(word) ?? 0) + 1)
    }
  }

  // 거의 모든 문서에 나오는 흔한 단어는 붙여도 문서를 나누지 못하므로 뒤로 보냅니다.
  if (docs.length >= FEW_DOCS) {
    for (const [word, score] of scores) scores.set(word, score * (1 - (spread.get(word) ?? 0) / docs.length) ** 2)
  }

  const ranked = [...scores].sort((a, b) => b[1] - a[1]).map(([word]) => word)
  const result: string[] = []
  const shown = (word: string) => result.includes(word)
  // 골라도 붙지 않는 단어와, 이미 보여 준 영문 단어의 단수형·복수형은 뺍니다.
  for (const word of ranked.slice(0, limit * 5)) {
    if (result.length === limit) break
    if (word.length > 20 || shown(`${word}s`) || (word.endsWith('s') && shown(word.slice(0, -1)))) continue
    if (heads.some((d) => matchRuleTags(d.title, [d.body], [word]).length > 0)) result.push(word)
  }
  return result
}
