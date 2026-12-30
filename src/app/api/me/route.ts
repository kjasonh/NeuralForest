import type { NextRequest } from 'next/server'
import { currentUser } from '@/lib/server/current-user'

/** 로그인한 사람을 알려 줍니다. */
export async function GET(request: NextRequest) {
  const user = await currentUser(request)
  return Response.json(user ? { email: user.email } : { error: 'login' }, {
    status: user ? 200 : 401,
    headers: { 'cache-control': 'no-store' },
  })
}
