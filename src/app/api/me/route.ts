import { NextResponse, type NextRequest } from 'next/server'
import { forUser, reply } from '@/lib/server/api'
import { currentUser } from '@/lib/server/current-user'
import { revokeDrive } from '@/lib/server/google'
import { clearCookie, readCookie } from '@/lib/server/session'

/** 앱을 열 때 로그인했는지 확인합니다. 하지 않았으면 email이 null입니다. */
export async function GET(request: NextRequest) {
  try {
    const user = await currentUser(request)
    return reply({ email: user?.email ?? null, picture: user?.picture ?? null })
  } catch {
    return reply({ error: 'failed' }, 500)
  }
}

/** 계정과 DB의 모든 기록을 지우고, 드라이브 권한도 돌려줍니다. 드라이브의 원본은 그대로 둡니다. (ST-06) */
export async function DELETE(request: NextRequest) {
  const drive = await readCookie(request, 'drive')
  const remove = forUser(
    async ({ user }) => {
      await user.library.deleteAccount()
      if (drive?.userId === user.id) await revokeDrive(drive.refreshToken)
      const response = NextResponse.json({ ok: true })
      clearCookie(response, 'session')
      clearCookie(response, 'drive')
      return response
    },
    { hasBody: false },
  )
  return remove(request, { params: Promise.resolve(undefined) })
}
