import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { NextRequest } from 'next/server'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET as callback } from '@/app/api/auth/callback/google/route'
import { GET as login } from '@/app/api/auth/login/route'
import { POST as driveToken } from '@/app/api/drive/token/route'
import { driveAccessToken, finishLogin, pickerSettings } from './google'
import { seal, unseal } from './session'

const client = { id: 'client-id', secret: 'client-secret' }
const attempt = { state: 's', nonce: 'n', verifier: 'v' }
const SCOPE = 'openid email profile https://www.googleapis.com/auth/drive.file'
const google = vi.fn<typeof fetch>()
let keys: ReturnType<typeof createLocalJWKSet>
let sign: (claims?: Record<string, unknown>, audience?: string) => Promise<string>

beforeAll(async () => {
  const pair = await generateKeyPair('RS256')
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), alg: 'RS256', kid: 'k' }] })
  sign = (claims = {}, audience = client.id) =>
    new SignJWT({ nonce: 'n', email: 'me@example.com', ...claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'k' })
      .setSubject('google-1')
      .setIssuer('https://accounts.google.com')
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(pair.privateKey)
})

beforeEach(() => {
  vi.stubEnv('SESSION_SECRET', 'test-session-secret-0123456789-0123456789')
  vi.stubEnv('GOOGLE_CLIENT_ID', client.id)
  vi.stubEnv('GOOGLE_CLIENT_SECRET', client.secret)
  vi.stubGlobal('fetch', google)
  google.mockReset()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('쿠키', () => {
  it('내용을 읽을 수 없게 암호화하고, 용도를 바꾸거나 고치면 거절한다', async () => {
    const token = await seal('session', { userId: 'user-1' })
    expect(token).not.toContain('user-1')
    expect(await unseal('session', token)).toMatchObject({ userId: 'user-1' })
    expect(await unseal('drive', token)).toBeNull()
    expect(await unseal('session', `${token.slice(0, -4)}AAAA`)).toBeNull()
  })

  it('비밀 값이 바뀌거나 없거나 짧으면 거절한다', async () => {
    const token = await seal('session', { userId: 'user-1' })
    for (const secret of ['another-session-secret-0123456789-012345', '', 'short']) {
      vi.stubEnv('SESSION_SECRET', secret)
      expect(await unseal('session', token)).toBeNull()
    }
    await expect(seal('session', { userId: 'user-1' })).rejects.toThrow()
  })
})

describe('구글 로그인', () => {
  const finish = async (token: object) => {
    google.mockResolvedValueOnce(Response.json(token))
    return finishLogin(client, 'https://app.example', 'code', attempt, keys)
  }

  it('드라이브는 앱이 만든 파일 권한만 요청하고, 비밀 값은 주소에 넣지 않는다', async () => {
    const response = await login(new NextRequest('https://app.example/api/auth/login'))
    const url = new URL(response.headers.get('location')!)
    expect(url.searchParams.get('scope')).toBe(SCOPE)
    expect(url.searchParams.get('redirect_uri')).toBe('https://app.example/api/auth/callback/google')
    expect(url.href).not.toContain(client.secret)
    expect(response.headers.get('set-cookie')).toMatch(/nf_login=.*HttpOnly/i)
  })

  it('확인된 계정이면 로그인한다', async () => {
    const login = async (claims?: Record<string, unknown>) =>
      finish({ id_token: await sign(claims), scope: SCOPE, refresh_token: 'r' })
    const me = { googleId: 'google-1', email: 'me@example.com', refreshToken: 'r' }
    expect(await login({ email_verified: true })).toEqual({ ...me, emailVerified: true })
    for (const claims of [{}, { email_verified: false }, { email_verified: 'true' }]) {
      expect(await login(claims)).toEqual({ ...me, emailVerified: false })
    }
  })

  it('프로필 사진은 구글의 https 주소만 받는다', async () => {
    const picture = async (value: unknown) => {
      const result = await finish({ id_token: await sign({ picture: value }), scope: SCOPE, refresh_token: 'r' })
      return 'error' in result ? result.error : result.picture
    }
    const good = 'https://lh3.googleusercontent.com/a/me=s96-c'
    expect(await picture(good)).toBe(good)
    for (const bad of ['http://lh3.googleusercontent.com/a', 'https://evil.example/a', 'https://evilgoogleusercontent.com/a', 'javascript:1', '', 1]) {
      expect(await picture(bad)).toBeUndefined()
    }
  })

  it('다른 앱의 토큰, 다른 로그인의 토큰, 가짜 토큰은 거절한다', async () => {
    const rest = { scope: SCOPE, refresh_token: 'r' }
    expect(await finish({ ...rest, id_token: await sign({}, 'other-app') })).toEqual({ error: 'failed' })
    expect(await finish({ ...rest, id_token: await sign({ nonce: 'x' }) })).toEqual({ error: 'failed' })
    expect(await finish({ ...rest, id_token: 'a.b.c' })).toEqual({ error: 'failed' })
    expect(await finish({ error: 'invalid_grant' })).toEqual({ error: 'failed' })
  })

  it('드라이브 권한을 끄고 동의하면 따로 알린다', async () => {
    expect(await finish({ id_token: await sign(), scope: 'openid email', refresh_token: 'r' })).toEqual({
      error: 'drive_denied',
    })
  })

  it('이 브라우저가 시작하지 않은 로그인은 구글에 묻지도 않고 거절한다', async () => {
    const back = (cookie?: string) =>
      callback(
        new NextRequest('https://app.example/api/auth/callback/google?code=c&state=wrong', {
          headers: cookie ? { cookie: `nf_login=${cookie}` } : {},
        }),
      )
    for (const cookie of [undefined, await seal('login', attempt)]) {
      const response = await back(cookie)
      expect(response.headers.get('location')).toBe('https://app.example/?login=failed')
      expect(response.headers.get('set-cookie')).not.toContain('nf_session')
    }
    expect(google).not.toHaveBeenCalled()
  })
})

describe('드라이브 토큰', () => {
  it('로그인하지 않으면 주지 않는다 (ST-01)', async () => {
    const response = await driveToken(new NextRequest('https://app.example/api/drive/token', { method: 'POST' }))
    expect(response.status).toBe(401)
    expect(google).not.toHaveBeenCalled()
  })

  it('파일 선택 창의 키는 설정이 모두 있을 때만 준다 (IN-09)', () => {
    vi.stubEnv('GOOGLE_PICKER_KEY', 'picker-key')
    expect(pickerSettings('1234-abc.apps.googleusercontent.com')).toEqual({ key: 'picker-key', appId: '1234' })
    expect(pickerSettings('client-id')).toBeNull()
    vi.stubEnv('GOOGLE_PICKER_KEY', ' ')
    expect(pickerSettings('1234-abc.apps.googleusercontent.com')).toBeNull()
  })

  it('권한이 취소됐으면 연결이 끊긴 것으로, 그 밖에는 일시적인 실패로 본다', async () => {
    google.mockResolvedValueOnce(Response.json({ error: 'invalid_grant' }, { status: 400 }))
    expect(await driveAccessToken(client, 'r')).toBe('disconnected')
    google.mockRejectedValueOnce(new Error('network'))
    expect(await driveAccessToken(client, 'r')).toBe('failed')
  })
})
