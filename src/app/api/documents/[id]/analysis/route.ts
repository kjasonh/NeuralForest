import { badRequest, forUser, parseSummary, parseTags, reply } from '@/lib/server/api'

/** 분석을 끝내고 태그와 한 줄 설명을 붙입니다. */
export const PUT = forUser(async ({ user, body, id }) => {
  const tags = parseTags(body.tags)
  const summary = parseSummary(body.summary)
  const { status } = body
  if (!tags || summary === null || (status !== 'done' && status !== 'no_text')) return badRequest()
  return reply({ tags: await user.library.finishAnalysis(id, status, tags, summary) })
})
