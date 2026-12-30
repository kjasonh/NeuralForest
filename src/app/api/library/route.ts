import { forUser, reply } from '@/lib/server/api'

/** 문서 목록과 큰 팩, 고른 주제. 본문은 크기가 커서 문서를 열 때 따로 받습니다. */
export const GET = forUser(
  async ({ user }) => {
    const { library } = user
    const [docs, packs, topics] = await Promise.all([library.list(), library.packs(), library.topics()])
    return reply({ docs, packs, topics })
  },
  { hasBody: false },
)
