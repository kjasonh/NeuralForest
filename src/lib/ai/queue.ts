import type { Answer, Failure } from './client'
import { MAX_KNOWN_TAGS, MAX_TAG_LENGTH, MAX_TEXT, type TagRequest, type TagResults } from './contract'
import { chooseText } from './excerpt'

/** 보내는 간격. 분당 한도(15회)보다 느린 1분 10회입니다. (AI-04) */
export const SEND_INTERVAL = 6_000
const MINUTE_LIMIT_WAIT = 60_000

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

/** 한 번에 하나씩, 간격을 지켜 보내는 함수를 만듭니다. 여러 묶음이 같은 함수를 함께 써야 간격이 지켜집니다. */
export function createTagger(send: (request: TagRequest) => Promise<Answer>) {
  let nextAt = 0

  const sendSpaced = async (makeRequest: () => Promise<TagRequest>) => {
    const delay = nextAt - Date.now()
    if (delay > 0) await wait(delay)
    nextAt = Date.now() + SEND_INTERVAL
    // 기다리는 동안 바뀐 태그도 들어가도록, 보내기 직전에 만듭니다. (TG-05)
    return send(await makeRequest())
  }

  /** 분당 한도에 걸리면 1분 뒤에 한 번만 더 보냅니다. 답이 없는 문서를 다시 보내는 일은 부르는 쪽이 합니다. */
  return async function tag(makeRequest: () => Promise<TagRequest>): Promise<Attempt> {
    let answer = await sendSpaced(makeRequest)
    if ('failure' in answer && answer.failure === 'minute_limit') {
      nextAt = Date.now() + MINUTE_LIMIT_WAIT
      answer = await sendSpaced(makeRequest)
    }
    if ('results' in answer) return answer
    return isStop(answer.failure) ? { stop: answer.failure } : { failed: true }
  }
}
