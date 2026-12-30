import 'server-only'
import type { NextRequest } from 'next/server'
import { database } from './db'
import { createLibrary, userEmail, type Library } from './library'
import { readCookie } from './session'

export interface CurrentUser {
  id: string
  email: string
  picture: string | null
  library: Library
}

/** 로그인한 사람과 그 사람의 보관함입니다. 쿠키가 없거나 계정이 지워졌으면 null입니다. (ST-01) */
export async function currentUser(request: NextRequest): Promise<CurrentUser | null> {
  const session = await readCookie(request, 'session')
  if (!session) return null
  const query = database()
  const email = await userEmail(query, session.userId)
  return email === null ? null : { id: session.userId, email, picture: session.picture ?? null, library: createLibrary(query, session.userId) }
}
