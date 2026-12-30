import { forUser, reply } from '@/lib/server/api'

/** 문서의 모든 기록을 지웁니다. 드라이브의 원본은 건드리지 않고, 고른 때만 브라우저가 휴지통으로 옮깁니다. (ST-05) */
export const DELETE = forUser(
  async ({ user, id }) => {
    const deleted = await user.library.deleteDocument(id)
    return deleted ? reply(deleted) : reply({ error: 'not_found' }, 404)
  },
  { hasBody: false },
)
