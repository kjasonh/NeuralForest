import 'server-only'
import { createHash } from 'node:crypto'
import { EncryptJWT, jwtDecrypt } from 'jose'
import type { NextRequest, NextResponse } from 'next/server'

/*
 * 로그인 상태를 암호화한 쿠키로 기억합니다.
 * 드라이브 갱신 토큰도 같은 방법으로 쿠키에만 두고 DB에는 저장하지 않습니다. (개발 계획 5장 5번)
 */

const DAY = 60 * 60 * 24
const COOKIES = {
  session: { name: 'nf_session', path: '/', maxAge: 30 * DAY },
  drive: { name: 'nf_drive', path: '/api', maxAge: 30 * DAY },
  // 구글에 다녀오는 동안만 씁니다.
  login: { name: 'nf_login', path: '/api/auth', maxAge: 600 },
} as const

interface Contents {
  /** 프로필 사진 주소는 DB에 두지 않고 여기에만 둡니다. */
  session: { userId: string; picture?: string }
  drive: { refreshToken: string; userId: string }
  login: { state: string; nonce: string; verifier: string }
}
type Kind = keyof Contents

const MIN_SECRET_LENGTH = 32

/** 비밀 값이 없거나 짧으면 null이고, 그때는 아무도 로그인할 수 없습니다. */
function encryptionKey(): Uint8Array | null {
  const secret = process.env.SESSION_SECRET?.trim()
  return secret && secret.length >= MIN_SECRET_LENGTH ? createHash('sha256').update(secret).digest() : null
}

export async function seal<K extends Kind>(kind: K, contents: Contents[K]): Promise<string> {
  const key = encryptionKey()
  if (!key) throw new Error('SESSION_SECRET is not set')
  return new EncryptJWT({ ...contents })
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    // 다른 용도의 쿠키를 바꿔 넣어도 통하지 않게 합니다.
    .setAudience(kind)
    .setIssuedAt()
    .setExpirationTime(`${COOKIES[kind].maxAge}s`)
    .encrypt(key)
}

export async function unseal<K extends Kind>(kind: K, token: string | undefined): Promise<Contents[K] | null> {
  const key = encryptionKey()
  if (!key || !token) return null
  try {
    const { payload } = await jwtDecrypt(token, key, {
      audience: kind,
      keyManagementAlgorithms: ['dir'],
      contentEncryptionAlgorithms: ['A256GCM'],
    })
    return payload as unknown as Contents[K]
  } catch {
    return null
  }
}

export const readCookie = <K extends Kind>(request: NextRequest, kind: K) =>
  unseal(kind, request.cookies.get(COOKIES[kind].name)?.value)

export async function writeCookie<K extends Kind>(response: NextResponse, kind: K, contents: Contents[K]) {
  const { name, path, maxAge } = COOKIES[kind]
  response.cookies.set(name, await seal(kind, contents), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    // 구글에서 돌아올 때도 읽어야 해서 strict를 쓰지 않습니다. 다른 사이트의 POST에는 실리지 않습니다.
    sameSite: 'lax',
    path,
    maxAge,
  })
}

export function clearCookie(response: NextResponse, kind: Kind) {
  const { name, path } = COOKIES[kind]
  response.cookies.set(name, '', { path, maxAge: 0 })
}
