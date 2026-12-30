import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'

/*
 * 구글 로그인과 드라이브 권한입니다. 드라이브는 앱이 만들었거나 사용자가 고른 파일만 다루는 drive.file만 씁니다. (ST-03)
 */

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))

const random = () => randomBytes(32).toString('base64url')

export function googleClient(): { id: string; secret: string } | null {
  const id = process.env.GOOGLE_CLIENT_ID?.trim()
  const secret = process.env.GOOGLE_CLIENT_SECRET?.trim()
  return id && secret ? { id, secret } : null
}

/**
 * 파일 선택 창(Picker)을 띄우는 키입니다. 브라우저가 써야 하는 키라서, 구글에서 우리 주소와 Picker API로만
 * 쓰도록 제한하고 로그인한 사람에게만 줍니다. appId는 클라이언트 번호 앞의 프로젝트 번호입니다. (IN-09)
 */
export function pickerSettings(clientId: string): { key: string; appId: string } | null {
  const key = process.env.GOOGLE_PICKER_KEY?.trim()
  const appId = /^\d+(?=-)/.exec(clientId)?.[0]
  return key && appId ? { key, appId } : null
}

export const redirectUri = (origin: string) => `${origin}/api/auth/callback/google`

export function startLogin(clientId: string, origin: string) {
  const attempt = { state: random(), nonce: random(), verifier: random() }
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(origin),
    response_type: 'code',
    scope: `openid email profile ${DRIVE_SCOPE}`,
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge: createHash('sha256').update(attempt.verifier).digest('base64url'),
    code_challenge_method: 'S256',
    // 갱신 토큰은 동의 화면을 거칠 때만 옵니다.
    access_type: 'offline',
    prompt: 'consent',
  }).toString()
  return { url, attempt }
}

interface TokenResponse {
  access_token?: string
  expires_in?: number
  refresh_token?: string
  scope?: string
  id_token?: string
  error?: string
}

async function postToken(params: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams(params),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  })
  return (await response.json().catch(() => ({ error: 'bad_response' }))) as TokenResponse
}

export type LoginResult =
  | { googleId: string; email: string; emailVerified: boolean; picture?: string; refreshToken: string }
  | { error: 'drive_denied' | 'failed' }

/** 구글이 준 프로필 사진 주소만 받습니다. */
function pictureUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 500 || !URL.canParse(value)) return undefined
  const { protocol, hostname } = new URL(value)
  return protocol === 'https:' && hostname.endsWith('.googleusercontent.com') ? value : undefined
}

export async function finishLogin(
  client: { id: string; secret: string },
  origin: string,
  code: string,
  attempt: { nonce: string; verifier: string },
  keys: JWTVerifyGetKey = googleKeys,
): Promise<LoginResult> {
  const token = await postToken({
    grant_type: 'authorization_code',
    client_id: client.id,
    client_secret: client.secret,
    redirect_uri: redirectUri(origin),
    code,
    code_verifier: attempt.verifier,
  })
  if (!token.id_token) return { error: 'failed' }
  try {
    const { payload } = await jwtVerify(token.id_token, keys, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: client.id,
      algorithms: ['RS256'],
    })
    if (payload.nonce !== attempt.nonce || !payload.sub || typeof payload.email !== 'string') return { error: 'failed' }
    // 동의 화면에서 드라이브만 끌 수 있습니다. 원본을 저장할 수 없으므로 다시 묻습니다.
    if (!token.scope?.split(' ').includes(DRIVE_SCOPE) || !token.refresh_token) return { error: 'drive_denied' }
    return {
      googleId: payload.sub,
      email: payload.email,
      emailVerified: payload.email_verified === true,
      picture: pictureUrl(payload.picture),
      refreshToken: token.refresh_token,
    }
  } catch {
    return { error: 'failed' }
  }
}

/** 앱에 준 권한을 구글에서 거둡니다. 실패해도 구글 계정 설정에서 거둘 수 있어 멈추지 않습니다. */
export async function revokeDrive(refreshToken: string): Promise<void> {
  await fetch('https://oauth2.googleapis.com/revoke', {
    method: 'POST',
    body: new URLSearchParams({ token: refreshToken }),
    cache: 'no-store',
    signal: AbortSignal.timeout(5_000),
  }).catch(() => {})
}

/** 브라우저가 드라이브와 직접 주고받을 때 쓰는 약 1시간짜리 토큰입니다. 연결이 끊겼으면 disconnected입니다. */
export async function driveAccessToken(
  client: { id: string; secret: string },
  refreshToken: string,
): Promise<{ accessToken: string; expiresIn: number } | 'disconnected' | 'failed'> {
  try {
    const token = await postToken({
      grant_type: 'refresh_token',
      client_id: client.id,
      client_secret: client.secret,
      refresh_token: refreshToken,
    })
    if (token.access_token) return { accessToken: token.access_token, expiresIn: token.expires_in ?? 3600 }
    return token.error === 'invalid_grant' ? 'disconnected' : 'failed'
  } catch {
    return 'failed'
  }
}
