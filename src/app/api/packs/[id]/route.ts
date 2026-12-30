import { PACK_COLORS } from '@/lib/packs/palette'
import { badRequest, forUser, reply } from '@/lib/server/api'

const MAX_NAME = 60

/** 큰 팩의 이름이나 색을 바꿉니다. 이름을 비우면 든 카드팩의 이름으로 돌아갑니다. */
export const PUT = forUser(async ({ user, body, id }) => {
  const { name, color } = body
  if (name === undefined && color === undefined) return badRequest()
  if (name !== undefined && (typeof name !== 'string' || [...name.trim()].length > MAX_NAME || /\p{Cc}/u.test(name))) {
    return badRequest()
  }
  if (color !== undefined && !PACK_COLORS.some((_, i) => i === color)) return badRequest()
  const saved = await user.library.updatePack(id, {
    ...(name !== undefined && { name: name.toWellFormed().trim() || null }),
    ...(color !== undefined && { color: color as number }),
  })
  return saved ? reply({ ok: true }) : reply({ error: 'not_found' }, 404)
})
