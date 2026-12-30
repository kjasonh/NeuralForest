import { badRequest, forUser, reply } from '@/lib/server/api'
import { MAX_QUERY } from '@/lib/documents/rules'

/** 본문에서 찾습니다. 검색어가 주소와 접속 기록에 남지 않도록 POST로 받습니다. (FD-08) */
export const POST = forUser(async ({ user, body }) => {
  const { query } = body
  if (typeof query !== 'string' || [...query].length > MAX_QUERY || query.trim() === '') return badRequest()
  if (!(await user.library.takeSearch())) return reply({ error: 'daily_limit' }, 429)
  return reply({ hits: await user.library.search(query.toWellFormed().replaceAll('\0', '')) })
})
