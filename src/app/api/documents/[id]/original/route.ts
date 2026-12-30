import { badRequest, forUser, reply } from '@/lib/server/api'

/** 드라이브에 올린 원본의 번호를 적습니다. */
export const PUT = forUser(async ({ user, body, id }) => {
  const { driveFileId } = body
  if (typeof driveFileId !== 'string' || !/^[\w-]{10,200}$/.test(driveFileId)) return badRequest()
  const saved = await user.library.attachOriginal(id, driveFileId)
  return saved ? reply({ ok: true }) : reply({ error: 'not_found' }, 404)
})
