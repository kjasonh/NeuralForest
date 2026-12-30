import { badRequest, forUser, isUuid, reply } from '@/lib/server/api'
import { LIMITS } from '@/lib/server/library'

/** 큰 팩과 대표 팩을 다시 맞춥니다. 문서를 넣거나 지우거나 태그를 고친 뒤에 부릅니다. */
export const POST = forUser(async ({ user, body }) => {
  const { docIds } = body
  if (!Array.isArray(docIds) || docIds.length > LIMITS.documents || !docIds.every(isUuid)) return badRequest()
  return reply(await user.library.organize(docIds))
})
