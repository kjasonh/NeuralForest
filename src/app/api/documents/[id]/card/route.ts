import type { Tier } from '@/lib/packs/types'
import { badRequest, forUser, isTagName, reply } from '@/lib/server/api'

/** 대표 팩(home)이나 카드 등급(tier)을 직접 고릅니다. tier가 null이면 자동으로 돌아갑니다. */
export const PUT = forUser(async ({ user, body, id }) => {
  const { home, tier } = body
  let saved: boolean
  if (home !== undefined && tier === undefined) {
    if (!isTagName(home)) return badRequest()
    saved = await user.library.pickHome(id, home)
  } else if (tier !== undefined && home === undefined) {
    if (tier !== null && ![0, 1, 2, 3, 4].some((value) => value === tier)) return badRequest()
    saved = await user.library.pickTier(id, tier as Tier | null)
  } else {
    return badRequest()
  }
  return saved ? reply({ ok: true }) : reply({ error: 'not_found' }, 404)
})
