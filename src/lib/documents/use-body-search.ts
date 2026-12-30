import { useEffect, useState } from 'react'
import type { BodyHit } from './types'

export type SearchState = 'idle' | 'busy' | 'failed' | 'limit'
export type Hits = ReadonlyMap<string, BodyHit>
export type SearchBody = (query: string, signal: AbortSignal) => Promise<Hits | 'limit'>

/** 글자를 넣는 동안 요청을 줄이려고 잠깐 기다립니다. */
const WAIT = 300
const NONE: Hits = new Map()

/** 서버에 저장된 본문에서 찾습니다. 제목과 태그는 기다리지 않고 바로 거릅니다. (FD-08) */
export function useBodySearch(query: string, search: SearchBody, enabled: boolean): { hits: Hits; state: SearchState } {
  const wanted = enabled ? query.trim() : ''
  const [answer, setAnswer] = useState<{ query: string; hits: Hits; state: SearchState }>({ query: '', hits: NONE, state: 'idle' })

  useEffect(() => {
    if (wanted === '') return
    const abort = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const hits = await search(wanted, abort.signal)
        if (abort.signal.aborted) return
        setAnswer(hits === 'limit' ? { query: wanted, hits: NONE, state: 'limit' } : { query: wanted, hits, state: 'idle' })
      } catch {
        if (!abort.signal.aborted) setAnswer({ query: wanted, hits: NONE, state: 'failed' })
      }
    }, WAIT)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [wanted, search])

  if (wanted === '') return { hits: NONE, state: 'idle' }
  if (answer.query === wanted) return answer
  // 글자를 이어 적는 동안에는 앞의 결과를 두어 목록이 깜빡이지 않게 합니다.
  return { hits: answer.query !== '' && wanted.startsWith(answer.query) ? answer.hits : NONE, state: 'busy' }
}
