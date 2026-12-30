/*
 * 브라우저와 구글 드라이브가 직접 주고받습니다. 원본은 우리 서버를 거치지 않습니다. (PRD 7-7)
 */

export class DriveError extends Error {
  constructor(readonly reason: 'disconnected' | 'failed') {
    super(reason)
  }
}

interface PickerSettings {
  key: string
  appId: string
}
let token: { value: string; expiresAt: number; picker: PickerSettings | null } | null = null

let asking: ReturnType<typeof askToken> | null = null

/** 여러 파일을 함께 다뤄도 토큰은 한 번만 묻습니다. */
async function currentToken() {
  // 쓰는 도중에 끝나지 않도록 1분 일찍 새로 받습니다.
  if (token && token.expiresAt - 60_000 > Date.now()) return token
  asking ??= askToken().finally(() => (asking = null))
  return asking
}

async function askToken() {
  const response = await fetch('/api/drive/token', { method: 'POST' }).catch(() => {
    throw new DriveError('failed')
  })
  if (response.status === 409) throw new DriveError('disconnected')
  if (!response.ok) throw new DriveError('failed')
  const body = (await response.json()) as { accessToken: string; expiresIn: number; picker?: PickerSettings | null }
  token = { value: body.accessToken, expiresAt: Date.now() + body.expiresIn * 1000, picker: body.picker ?? null }
  return token
}

/** 파일 선택 창을 띄우는 데 필요한 것. 서버에 설정이 없으면 띄울 수 없습니다. */
export async function pickerAccess(): Promise<PickerSettings & { accessToken: string }> {
  const { value, picker } = await currentToken()
  if (!picker) throw new DriveError('failed')
  return { ...picker, accessToken: value }
}

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  const authorization = `Bearer ${(await currentToken()).value}`
  const response = await fetch(url, { ...init, headers: { ...init.headers, authorization } }).catch(() => {
    throw new DriveError('failed')
  })
  if (response.status === 401) {
    token = null
    throw new DriveError('disconnected')
  }
  if (!response.ok) throw new DriveError('failed')
  return response
}

const FILES = 'https://www.googleapis.com/drive/v3/files'

/** 원본을 올리고 드라이브 파일 번호를 돌려줍니다. */
export async function uploadOriginal(name: string, mimeType: string, content: Blob): Promise<string> {
  const start = await call('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id', {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': mimeType },
    body: JSON.stringify({ name, mimeType }),
  })
  const target = start.headers.get('location')
  if (!target) throw new DriveError('failed')
  const done = await call(target, { method: 'PUT', body: content })
  return ((await done.json()) as { id: string }).id
}

export async function downloadOriginal(fileId: string): Promise<Blob> {
  return (await call(`${FILES}/${encodeURIComponent(fileId)}?alt=media`)).blob()
}

/** 완전히 지우지 않고 휴지통으로 옮깁니다. (ST-05) */
export async function trashOriginal(fileId: string): Promise<void> {
  await call(`${FILES}/${encodeURIComponent(fileId)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ trashed: true }),
  })
}
