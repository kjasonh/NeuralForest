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

/** 올린 파일에 남기는 내용의 고유값. 이 앱에서만 보이고, 이름이 바뀌어도 찾을 수 있습니다. */
const MARK = 'sha256'

interface Found {
  id: string
  sha256Checksum?: string
  appProperties?: Record<string, string>
}

/**
 * 내용이 똑같은 원본이 드라이브에 남아 있으면 찾습니다. 문서를 지웠다가 다시 넣어도 사본이 쌓이지 않습니다. (ST-03)
 * 이 앱이 올렸거나 전에 고른 파일만 보입니다. 찾지 못하거나 물어보지 못하면 null이고, 그때는 새로 올립니다.
 */
export async function findOriginal(name: string, hash: string, inUse: ReadonlySet<string>): Promise<{ id: string; byApp: boolean } | null> {
  const title = name.replace(/[\\']/g, '\\$&')
  const search = new URLSearchParams({
    q: `trashed = false and 'me' in owners and (appProperties has { key='${MARK}' and value='${hash}' } or name = '${title}')`,
    fields: 'files(id,sha256Checksum,appProperties)',
    pageSize: '100',
  })
  try {
    const { files } = (await (await call(`${FILES}?${search}`)).json()) as { files: Found[] }
    // 드라이브에서 내용을 고쳤을 수 있어, 표시가 아니라 지금 내용의 고유값을 봅니다.
    const same = files.filter((f) => f.sha256Checksum === hash && !inUse.has(f.id))
    const byApp = (f: Found) => f.appProperties?.[MARK] === hash
    const found = same.find(byApp) ?? same.at(0)
    return found ? { id: found.id, byApp: byApp(found) } : null
  } catch {
    return null
  }
}

/** 원본을 올리고 드라이브 파일 번호를 돌려줍니다. */
export async function uploadOriginal(name: string, mimeType: string, content: Blob, hash: string): Promise<string> {
  const start = await call('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id', {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': mimeType },
    body: JSON.stringify({ name, mimeType, appProperties: { [MARK]: hash } }),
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
