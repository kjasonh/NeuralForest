import { checkSummary } from '@/lib/documents/summary'
import { FAILURE_REASONS, type Availability, type FailureReason, type TagRequest, type TagResults } from './contract'

/** ip_limit은 방화벽이 막은 것, denied는 로그인하지 않았거나 로그인이 끝난 것입니다. */
export type Failure = FailureReason | 'ip_limit' | 'denied'
export type Answer = { results: TagResults } | { failure: Failure }

export async function fetchAvailability(): Promise<Availability> {
  try {
    const response = await fetch('/api/tags')
    const { availability } = (await response.json()) as { availability?: Availability }
    return response.ok && availability ? availability : 'off'
  } catch {
    return 'off'
  }
}

export async function sendTagRequest(request: TagRequest): Promise<Answer> {
  try {
    const response = await fetch('/api/tags', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(30_000),
    })
    const body = (await response.json().catch(() => null)) as { results?: unknown; reason?: unknown } | null
    if (response.ok && Array.isArray(body?.results)) {
      const results = body.results as TagResults
      return { results: results.map((doc) => doc && { tags: doc.tags, summary: checkSummary(doc.summary) }) }
    }
    const reason = FAILURE_REASONS.find((r) => r === body?.reason)
    if (reason) return { failure: reason }
    if (response.status === 429) return { failure: 'ip_limit' }
    return { failure: response.status === 401 ? 'denied' : 'no_answer' }
  } catch {
    return { failure: 'no_answer' }
  }
}
