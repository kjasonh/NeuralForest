import type { NextRequest } from 'next/server'
import { cookies } from 'next/headers'
import { ACCESS_COOKIE, issueAccessToken } from '@/lib/server/access'
import { readJson } from '@/lib/server/body'

const NINETY_DAYS = 60 * 60 * 24 * 90

/** 접근 키가 맞으면, 화면 코드가 읽지 못하는 쿠키로 기억합니다. (개발 계획 5-2) */
export async function POST(request: NextRequest) {
  const body = await readJson(request, 1_000)
  const token = issueAccessToken((body as { key?: unknown } | null | undefined)?.key)
  if (!token) return Response.json({ error: 'denied' }, { status: 401 })
  const jar = await cookies()
  jar.set(ACCESS_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api',
    maxAge: NINETY_DAYS,
  })
  return Response.json({ ok: true })
}
