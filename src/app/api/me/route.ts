import type { NextRequest } from 'next/server'
import { reply } from '@/lib/server/api'
import { currentUser } from '@/lib/server/current-user'

/** 앱을 열 때 로그인했는지 확인합니다. 하지 않았으면 email이 null입니다. */
export async function GET(request: NextRequest) {
  try {
    return reply({ email: (await currentUser(request))?.email ?? null })
  } catch {
    return reply({ error: 'failed' }, 500)
  }
}
