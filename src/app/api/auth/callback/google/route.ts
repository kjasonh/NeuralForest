import { NextResponse, type NextRequest } from 'next/server'
import { database } from '@/lib/server/db'
import { finishLogin, googleClient } from '@/lib/server/google'
import { signIn } from '@/lib/server/library'
import { clearCookie, readCookie, writeCookie } from '@/lib/server/session'

/** 구글에서 돌아오는 곳입니다. 이 브라우저가 시작한 로그인인지 확인한 뒤에만 받습니다. */
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl
  const leave = (path: string) => {
    const response = NextResponse.redirect(new URL(path, origin))
    clearCookie(response, 'login')
    return response
  }

  const client = googleClient()
  const attempt = await readCookie(request, 'login')
  const code = searchParams.get('code')
  if (searchParams.get('error') === 'access_denied') return leave('/')
  if (!client || !attempt || !code || searchParams.get('state') !== attempt.state) return leave('/?login=failed')

  try {
    const result = await finishLogin(client, origin, code, attempt)
    if ('error' in result) return leave(`/?login=${result.error}`)
    const userId = await signIn(database(), result.googleId, result.email)
    const response = leave('/')
    await writeCookie(response, 'session', { userId, picture: result.picture })
    await writeCookie(response, 'drive', { refreshToken: result.refreshToken, userId })
    return response
  } catch {
    console.warn('login failed')
    return leave('/?login=failed')
  }
}
