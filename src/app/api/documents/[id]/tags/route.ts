import { badRequest, forUser, isTagName, parseTags, reply } from '@/lib/server/api'

export const POST = forUser(async ({ user, body, id }) => {
  const tags = parseTags(body.tags)
  return tags ? reply({ tags: await user.library.addTags(id, tags) }) : badRequest()
})

export const DELETE = forUser(async ({ user, body, id }) => {
  if (!isTagName(body.name)) return badRequest()
  await user.library.removeTag(id, body.name)
  return reply({ ok: true })
})
