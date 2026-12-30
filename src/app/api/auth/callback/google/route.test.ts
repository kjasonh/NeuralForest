import { NextRequest } from 'next/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { finishLogin, revokeDrive } from '@/lib/server/google'
import { signIn } from '@/lib/server/library'
import { seal } from '@/lib/server/session'
import { GET } from './route'

vi.mock('@/lib/server/db', () => ({ database: () => null }))
vi.mock('@/lib/server/library', () => ({ signIn: vi.fn() }))
vi.mock('@/lib/server/google', async (original) => ({
  ...(await original<typeof import('@/lib/server/google')>()),
  finishLogin: vi.fn(),
  revokeDrive: vi.fn(async () => {}),
}))

beforeEach(() => {
  vi.stubEnv('SESSION_SECRET', 'test-session-secret-0123456789-0123456789')
  vi.stubEnv('GOOGLE_CLIENT_ID', 'client-id')
  vi.stubEnv('GOOGLE_CLIENT_SECRET', 'client-secret')
  vi.stubEnv('ALLOWED_EMAILS', 'friend@example.com')
  vi.mocked(signIn).mockReset()
  vi.mocked(revokeDrive).mockClear()
})
afterEach(() => void vi.unstubAllEnvs())

async function comeBack(email: string, emailVerified = true) {
  vi.mocked(finishLogin).mockResolvedValue({ googleId: 'google-1', email, emailVerified, refreshToken: 'refresh' })
  const cookie = `nf_login=${await seal('login', { state: 's', nonce: 'n', verifier: 'v' })}`
  return GET(new NextRequest('https://app.example/api/auth/callback/google?state=s&code=c', { headers: { cookie } }))
}
const cookies = (response: Response) => response.headers.getSetCookie().join('\n')

it('허용한 이메일만 가입시킨다 (ST-10)', async () => {
  vi.mocked(signIn).mockResolvedValue('user-1')
  const response = await comeBack('friend@example.com')
  expect(vi.mocked(signIn).mock.calls[0].slice(1)).toEqual(['google-1', 'friend@example.com', true])
  expect(response.headers.get('location')).toBe('https://app.example/')
  expect(cookies(response)).toContain('nf_session=')
})

it('허용하지 않은 사람은 쿠키를 주지 않고, 받은 드라이브 권한도 돌려준다', async () => {
  vi.mocked(signIn).mockResolvedValue(null)
  for (const [email, verified] of [['stranger@example.com', true], ['friend@example.com', false]] as const) {
    const response = await comeBack(email, verified)
    expect(vi.mocked(signIn).mock.lastCall?.[3]).toBe(false)
    expect(response.headers.get('location')).toBe('https://app.example/?login=not_allowed')
    expect(cookies(response)).not.toMatch(/nf_(session|drive)=[^;]/)
    expect(revokeDrive).toHaveBeenLastCalledWith('refresh')
  }
})
