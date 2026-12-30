import type { NextRequest } from 'next/server'
import { currentUser } from '@/lib/server/current-user'
import { driveAccessToken, googleClient, pickerSettings } from '@/lib/server/google'
import { readCookie } from '@/lib/server/session'

const reply = (body: object, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

/** 브라우저가 드라이브에 직접 올리고 열 때 쓰는 짧은 토큰을 줍니다. 앱이 만들었거나 사용자가 고른 파일만 다룰 수 있습니다. */
export async function POST(request: NextRequest) {
  const user = await currentUser(request)
  if (!user) return reply({ error: 'login' }, 401)
  const client = googleClient()
  const drive = await readCookie(request, 'drive')
  if (!client || !drive || drive.userId !== user.id) return reply({ error: 'disconnected' }, 409)
  const token = await driveAccessToken(client, drive.refreshToken)
  if (token === 'disconnected') return reply({ error: 'disconnected' }, 409)
  return token === 'failed' ? reply({ error: 'failed' }, 502) : reply({ ...token, picker: pickerSettings(client.id) })
}
