import { badRequest, forUser, parseTags, reply } from '@/lib/server/api'

/** 분석을 끝내고 태그를 붙입니다. */
export const PUT = forUser(async ({ user, body, id }) => {
  const tags = parseTags(body.tags)
  const { status } = body
  if (!tags || (status !== 'done' && status !== 'no_text')) return badRequest()
  return reply({ tags: await user.library.finishAnalysis(id, status, tags) })
})
