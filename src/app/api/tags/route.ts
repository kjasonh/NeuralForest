import type { NextRequest } from 'next/server'
import {
  MAX_BATCH,
  MAX_KNOWN_TAGS,
  MAX_TAG_LENGTH,
  MAX_TEXT,
  type Availability,
  type FailureReason,
  type TagRequest,
} from '@/lib/ai/contract'
import { reply } from '@/lib/server/api'
import { readJson } from '@/lib/server/body'
import { currentUser, type CurrentUser } from '@/lib/server/current-user'
import { requestTags } from '@/lib/server/gemini'
import { isRegionAllowed } from '@/lib/server/region'
import { simulatedFailure } from '@/lib/server/simulate'

export const maxDuration = 30

// 4천 자 다섯 개와 태그 500개가 한글이어도 넉넉히 들어가는 크기입니다.
const MAX_BODY_BYTES = 200_000

const STATUS: Record<FailureReason, number> = { minute_limit: 429, daily_limit: 429, no_answer: 502, region: 403 }

function availabilityOf(request: NextRequest, user: CurrentUser | null): Availability {
  if (!isRegionAllowed(request.headers) || simulatedFailure() === 'region') return 'region'
  // 설정이 빠지면 막습니다. 어느 설정이 없는지는 알려 주지 않습니다.
  if (!process.env.GEMINI_API_KEY) return 'off'
  return user ? 'ready' : 'locked'
}

function parseRequest(body: unknown): TagRequest | null {
  if (typeof body !== 'object' || body === null) return null
  const { texts, tags } = body as Record<string, unknown>
  if (!Array.isArray(texts) || texts.length === 0 || texts.length > MAX_BATCH) return null
  if (!texts.every((text) => typeof text === 'string' && text.trim() && text.length <= MAX_TEXT)) return null
  if (!Array.isArray(tags) || tags.length > MAX_KNOWN_TAGS) return null
  const valid = tags.every((tag) => typeof tag === 'string' && tag !== '' && [...tag].length <= MAX_TAG_LENGTH)
  return valid ? { texts, tags } : null
}

/** 로그인을 확인할 수 없으면 로그인하지 않은 것으로 봅니다. */
const signedIn = (request: NextRequest) => currentUser(request).catch(() => null)

/** AI를 쓸 수 있는지 알려 줍니다. 앱을 열 때 한 번 부릅니다. */
export async function GET(request: NextRequest) {
  const availability = availabilityOf(request, await signedIn(request))
  return reply({ available: availability === 'ready', availability })
}

/** 태그를 만듭니다. 제미나이를 부르기 전에 로그인, 지역, 크기, 계정의 하루 한도를 모두 확인합니다. */
export async function POST(request: NextRequest) {
  const user = await signedIn(request)
  const availability = availabilityOf(request, user)
  if (availability === 'region') return reply({ reason: 'region' }, STATUS.region)
  if (!user || availability !== 'ready') return reply({ error: 'denied' }, 401)

  const input = parseRequest(await readJson(request, MAX_BODY_BYTES))
  if (!input) return reply({ error: 'bad_request' }, 400)

  const allowed = await user.library.takeAiCall().catch(() => false)
  if (!allowed) return reply({ reason: 'daily_limit' }, STATUS.daily_limit)

  const simulated = simulatedFailure()
  // Vercel 방화벽은 이유 없이 429만 돌려줍니다.
  if (simulated === 'ip_limit') return new Response(null, { status: 429 })
  const result = simulated ? { reason: simulated } : await requestTags(input, process.env.GEMINI_API_KEY!)
  return 'results' in result ? reply(result) : reply(result, STATUS[result.reason])
}
