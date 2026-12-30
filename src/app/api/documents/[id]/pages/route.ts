import { badRequest, forUser, reply } from '@/lib/server/api'

export const GET = forUser(async ({ user, id }) => reply({ pages: await user.library.pages(id) }), { hasBody: false })

/** 글자를 여러 쪽씩 나눠 저장합니다. */
export const PUT = forUser(
  async ({ user, body, id }) => {
    const { pages } = body
    if (!Array.isArray(pages) || pages.length === 0) return badRequest()
    const valid = pages.every(
      (page: { no?: unknown; text?: unknown } | null) =>
        Number.isInteger(page?.no) && (page!.no as number) > 0 && typeof page!.text === 'string',
    )
    if (!valid || new Set(pages.map((page) => page.no)).size !== pages.length) return badRequest()
    const saved = await user.library.savePages(
      id,
      // DB에 넣을 수 없는 글자를 뺍니다.
      pages.map((page: { no: number; text: string }) => ({
        no: page.no,
        text: page.text.toWellFormed().replaceAll('\0', ''),
      })),
    )
    return saved ? reply({ ok: true }) : reply({ error: 'full' }, 413)
  },
  { maxBytes: Infinity },
)
