import type { PDFDocumentProxy } from 'pdfjs-dist'

/*
 * PDF 첫 쪽 그림입니다. 만들지 못해도 문서는 넣습니다. (디자인 명세서 10장)
 */

export interface Preview {
  image: Blob
  width: number
  height: number
}

export const PREVIEW_WIDTH = 640
const MAX_BYTES = 150_000
/** 아주 긴 쪽은 카드에 보이는 위쪽만 그립니다. */
const MAX_HEIGHT = 1_600
const QUALITIES = [0.75, 0.6, 0.45, 0.3]

export async function renderPreview(pdf: PDFDocumentProxy): Promise<Preview | null> {
  if (typeof document === 'undefined') return null
  try {
    const page = await pdf.getPage(1)
    const viewport = page.getViewport({ scale: PREVIEW_WIDTH / page.getViewport({ scale: 1 }).width })
    const canvas = document.createElement('canvas')
    canvas.width = PREVIEW_WIDTH
    canvas.height = Math.min(Math.ceil(viewport.height), MAX_HEIGHT)
    await page.render({ canvas, viewport, background: '#ffffff' }).promise
    page.cleanup()
    for (const quality of QUALITIES) {
      const image = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', quality))
      if (image?.type !== 'image/webp') return null
      if (image.size <= MAX_BYTES) return { image, width: canvas.width, height: canvas.height }
    }
  } catch {
    // 첫 쪽이 깨진 문서입니다. 카드에는 형식만 보여 줍니다.
  }
  return null
}

export async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

/*
 * 한 번 받은 그림은 이 브라우저에 보관해 다시 받지 않습니다. 계정마다 따로 두고, 로그아웃하면 지웁니다.
 */
const CACHE = 'neuralforest-previews:'
const addressOf = (docId: string) => `/preview-cache/${docId}`

export function createPreviewCache(owner: string) {
  const open = async () => {
    await clearPreviews(owner)
    return caches.open(CACHE + owner)
  }
  let opening: Promise<Cache> | null = null
  const cache = () => (opening ??= open())
  return {
    async read(docId: string): Promise<Blob | null> {
      try {
        return (await (await cache()).match(addressOf(docId)))?.blob() ?? null
      } catch {
        return null
      }
    },
    async remove(docId: string) {
      try {
        await (await cache()).delete(addressOf(docId))
      } catch {
        // 보관한 적이 없으면 지울 것도 없습니다.
      }
    },
    async write(docId: string, image: Blob) {
      try {
        await (await cache()).put(addressOf(docId), new Response(image, { headers: { 'content-type': 'image/webp' } }))
      } catch {
        // 보관하지 못하면 다음에 다시 받습니다.
      }
    },
  }
}

/** 다른 계정의 그림을 지웁니다. keep을 주지 않으면 모두 지웁니다. */
export async function clearPreviews(keep?: string) {
  try {
    const names = (await caches.keys()).filter((name) => name.startsWith(CACHE) && name !== CACHE + keep)
    await Promise.all(names.map((name) => caches.delete(name)))
  } catch {
    // 저장 공간을 쓸 수 없는 브라우저에는 지울 것도 없습니다.
  }
}
