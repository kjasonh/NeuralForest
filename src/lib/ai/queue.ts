import type { Answer, Failure } from './client'
import { MAX_KNOWN_TAGS, MAX_TAG_LENGTH, MAX_TEXT, type TagRequest, type TagResults } from './contract'
import { chooseText } from './excerpt'

/** 어느 1분을 잘라 보아도 이만큼만 보냅니다. 모두 함께 쓰는 무료 한도(15회)보다 적게 잡았습니다. (AI-04) */
const SENDS_PER_MINUTE = 10
const MINUTE = 60_000
/** 제미나이가 바빠서 답하지 못했을 때 쉬는 시간. 바로 다시 보내면 또 막히기 쉽습니다. */
const BUSY_WAIT = 2_000

/** 남은 문서도 보내 봐야 막히는 실패입니다. */
const STOPS = ['daily_limit', 'ip_limit', 'region', 'denied'] as const satisfies Failure[]
export type StopReason = (typeof STOPS)[number]
const isStop = (failure: Failure): failure is StopReason => STOPS.some((stop) => stop === failure)

export type Attempt = { results: TagResults } | { failed: true } | { stop: StopReason }

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** 문서마다 고른 글자와 태그 목록만 담습니다. 많이 쓰는 태그가 앞에 와야 합니다. (AI-01) */
export function buildRequest(docs: string[][], knownTags: string[]): TagRequest {
  return {
    texts: docs.map((pages) => chooseText(pages, MAX_TEXT)),
    tags: [...new Set(knownTags)].filter((name) => [...name].length <= MAX_TAG_LENGTH).slice(0, MAX_KNOWN_TAGS),
  }
}

/** 한 번에 하나씩, 1분에 보내는 횟수를 세며 보내는 함수를 만듭니다. 여러 묶음이 같은 함수를 함께 써야 횟수가 맞습니다. */
export function createTagger(send: (request: TagRequest) => Promise<Answer>) {
  /** 최근에 보낸 시각. 오래된 것이 앞에 옵니다. */
  let sentAt: number[] = []
  let restUntil = 0

  const sendCounted = async (makeRequest: () => Promise<TagRequest>) => {
    const full = sentAt.length >= SENDS_PER_MINUTE
    const delay = Math.max(restUntil, full ? sentAt[0] + MINUTE : 0) - Date.now()
    if (delay > 0) await wait(delay)
    sentAt = [...sentAt, Date.now()].slice(-SENDS_PER_MINUTE)
    // 기다리는 동안 바뀐 태그도 들어가도록, 보내기 직전에 만듭니다. (TG-05)
    const answer = await send(await makeRequest())
    if ('failure' in answer) restUntil = Date.now() + (answer.failure === 'minute_limit' ? MINUTE : BUSY_WAIT)
    return answer
  }

  /** 분당 한도에 걸리면 1분 뒤에 한 번만 더 보냅니다. 답이 없는 문서를 다시 보내는 일은 부르는 쪽이 합니다. */
  return async function tag(makeRequest: () => Promise<TagRequest>): Promise<Attempt> {
    let answer = await sendCounted(makeRequest)
    if ('failure' in answer && answer.failure === 'minute_limit') answer = await sendCounted(makeRequest)
    if ('results' in answer) return answer
    return isStop(answer.failure) ? { stop: answer.failure } : { failed: true }
  }
}
