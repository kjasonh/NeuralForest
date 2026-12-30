import 'server-only'

/** 정한 크기까지만 읽습니다. 넘거나 JSON이 아니면 undefined입니다. */
export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  if (!request.body || Number(request.headers.get('content-length') ?? 0) > maxBytes) return undefined
  const chunks: Uint8Array[] = []
  let size = 0
  // 헤더에 적힌 크기는 믿을 수 없으므로 읽으면서 다시 셉니다.
  for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength
    if (size > maxBytes) return undefined
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return undefined
  }
}
