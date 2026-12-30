import { NextResponse } from 'next/server'
import { clearCookie } from '@/lib/server/session'

export function POST() {
  const response = NextResponse.json({ ok: true })
  clearCookie(response, 'session')
  clearCookie(response, 'drive')
  return response
}
