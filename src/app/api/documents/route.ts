import { badRequest, forUser, isUuid, reply } from '@/lib/server/api'
import { LIMITS } from '@/lib/server/library'

/** 문서 자리를 만듭니다. 원본과 글자는 이어서 따로 저장합니다. */
export const POST = forUser(async ({ user, body }) => {
  const { id, title, type, hash, pageCount, addedAt, mode } = body
  if (!isUuid(id)) return badRequest()
  if (typeof title !== 'string' || !title.trim() || title.length > 300) return badRequest()
  if (type !== 'pdf' && type !== 'md') return badRequest()
  if (mode !== 'ai' && mode !== 'rule') return badRequest()
  if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash)) return badRequest()
  if (typeof pageCount !== 'number' || !Number.isInteger(pageCount) || pageCount < 1) return badRequest()
  if (typeof addedAt !== 'string' || !/^\d{4}-\d\d-\d\dT/.test(addedAt) || Number.isNaN(Date.parse(addedAt))) {
    return badRequest()
  }
  if (pageCount > LIMITS.pagesPerDocument) return reply({ error: 'too_long' }, 413)

  const result = await user.library.create({
    id,
    title: title.toWellFormed().replaceAll('\0', ''),
    type,
    hash,
    pageCount,
    addedAt,
    mode,
  })
  if (result.state === 'full') return reply({ error: 'full' }, 413)
  return result.state === 'duplicate' ? reply({ error: 'duplicate' }, 409) : reply(result)
})
