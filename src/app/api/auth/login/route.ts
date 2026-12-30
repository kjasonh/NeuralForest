import { NextResponse, type NextRequest } from 'next/server'
import { googleClient, startLogin } from '@/lib/server/google'
import { writeCookie } from '@/lib/server/session'

/** 구글 로그인 화면으로 보냅니다. */
export async function GET(request: NextRequest) {
  const { origin } = request.nextUrl
  const client = googleClient()
  if (!client) return NextResponse.redirect(new URL('/?login=failed', origin))
  const { url, attempt } = startLogin(client.id, origin)
  const response = NextResponse.redirect(url)
  await writeCookie(response, 'login', attempt)
  return response
}
