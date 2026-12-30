import { badRequest, forUser, isTagName, reply } from '@/lib/server/api'

/** 고른 주제를 더하고, 주제 고르기 창을 띄웠다고 적습니다. (RT-04) */
export const POST = forUser(async ({ user, body }) => {
  const names = body.names ?? []
  if (!Array.isArray(names) || names.length > 5 || !names.every(isTagName)) return badRequest()
  await user.library.markTopicsAsked()
  if (names.length > 0) await user.library.addTopics(names)
  return reply({ ok: true })
})
