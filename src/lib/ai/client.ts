import { FAILURE_REASONS, type Availability, type FailureReason, type TagRequest } from './contract'

/** ip_limit은 방화벽이 막은 것, denied는 접근 키가 없거나 만료된 것입니다. */
export type Failure = FailureReason | 'ip_limit' | 'denied'
export type Answer = { tags: string[] } | { failure: Failure }

export async function fetchAvailability(): Promise<Availability> {
  try {
    const response = await fetch('/api/tags')
    const { availability } = (await response.json()) as { availability?: Availability }
    return response.ok && availability ? availability : 'off'
  } catch {
    return 'off'
  }
}

export async function unlock(key: string): Promise<'ok' | 'wrong' | 'failed'> {
  try {
    const response = await fetch('/api/access', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key }),
    })
    return response.ok ? 'ok' : response.status === 401 ? 'wrong' : 'failed'
  } catch {
    return 'failed'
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
    const body = (await response.json().catch(() => null)) as { tags?: unknown; reason?: unknown } | null
    if (response.ok && Array.isArray(body?.tags)) return { tags: body.tags as string[] }
    const reason = FAILURE_REASONS.find((r) => r === body?.reason)
    if (reason) return { failure: reason }
    if (response.status === 429) return { failure: 'ip_limit' }
    return { failure: response.status === 401 ? 'denied' : 'no_answer' }
  } catch {
    return { failure: 'no_answer' }
  }
}
