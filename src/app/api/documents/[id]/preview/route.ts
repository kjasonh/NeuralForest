import { badRequest, forUser, reply } from '@/lib/server/api'
import { LIMITS } from '@/lib/server/library'

const isSize = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0 && (value as number) <= 4096
const isWebp = (image: Buffer) =>
  image.subarray(0, 4).toString('latin1') === 'RIFF' && image.subarray(8, 12).toString('latin1') === 'WEBP'

/** PDF 첫 쪽 그림. 다른 사람이 받을 수 있는 캐시에 남지 않게 합니다. */
export const GET = forUser(
  async ({ user, id }) => {
    const image = await user.library.preview(id)
    if (!image) return reply({ error: 'not_found' }, 404)
    return new Response(new Uint8Array(image), {
      headers: { 'content-type': 'image/webp', 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' },
    })
  },
  { hasBody: false },
)

export const PUT = forUser(
  async ({ user, body, id }) => {
    const { image, width, height } = body
    if (typeof image !== 'string' || !isSize(width) || !isSize(height)) return badRequest()
    const bytes = Buffer.from(image, 'base64')
    if (bytes.byteLength > LIMITS.previewBytes || !isWebp(bytes)) return badRequest()
    const saved = await user.library.savePreview(id, bytes, width, height)
    return saved ? reply({ ok: true }) : reply({ error: 'full' }, 413)
  },
  { maxBytes: 300_000 },
)
