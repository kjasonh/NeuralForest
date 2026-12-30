import { renderPreview, type Preview } from '@/lib/documents/preview'
import type { DocType } from '@/lib/documents/types'
import { typeOf } from './files'

export type UnreadableReason = 'password' | 'broken' | 'empty' | 'drive' | 'disconnected'

export class UnreadableFileError extends Error {
  constructor(readonly reason: UnreadableReason) {
    super(reason)
  }
}

export interface OpenedFile {
  type: DocType
  pageCount: number
  /** PDF 첫 쪽 그림. readPages보다 먼저 불러야 합니다. */
  readPreview(): Promise<Preview | null>
  /** 쪽별로 뽑은 글자. MD는 한 칸입니다. */
  readPages(): Promise<string[]>
}

export async function sha256(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// 맥에서 만든 문서의 나뉜 한글을 합치고, DB에 넣을 수 없는 글자(NUL)를 뺍니다.
const clean = (text: string) => text.normalize('NFC').replaceAll('\0', '')

function decodeMarkdown(bytes: ArrayBuffer): string {
  // 예전 윈도우에서 만든 한글 파일은 UTF-8이 아닐 수 있습니다.
  for (const encoding of ['utf-8', 'euc-kr']) {
    try {
      const text = new TextDecoder(encoding, { fatal: true }).decode(bytes)
      if (!text.includes('\0')) return clean(text)
    } catch {
      // 다음 방식으로 읽어 봅니다.
    }
  }
  throw new UnreadableFileError('broken')
}

interface TextPiece {
  str: string
  hasEOL: boolean
}

export const joinPieces = (items: object[]) =>
  clean(
    items
      .filter((item): item is TextPiece => 'str' in item)
      .map((item) => item.str + (item.hasEOL ? '\n' : ''))
      .join(''),
  ).trim()

async function openPdf(bytes: ArrayBuffer): Promise<OpenedFile> {
  // 크기가 커서 PDF를 넣을 때만 불러옵니다.
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc ||= '/pdfjs/pdf.worker.min.mjs'
  const task = pdfjs.getDocument({ data: bytes, cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, verbosity: 0 })
  const pdf = await task.promise.catch((error: unknown) => {
    void task.destroy()
    const locked = error instanceof Error && error.name === 'PasswordException'
    throw new UnreadableFileError(locked ? 'password' : 'broken')
  })
  return {
    type: 'pdf',
    pageCount: pdf.numPages,
    readPreview: () => renderPreview(pdf),
    async readPages() {
      const readPage = async (number: number) => {
        try {
          const page = await pdf.getPage(number)
          const text = joinPieces((await page.getTextContent()).items)
          page.cleanup()
          return text
        } catch {
          // 한 쪽만 깨졌으면 그 쪽만 비우고 계속합니다.
          return ''
        }
      }
      try {
        const pages: string[] = []
        for (let number = 1; number <= pdf.numPages; number++) pages.push(await readPage(number))
        return pages
      } finally {
        void task.destroy()
      }
    },
  }
}

/** 파일을 열어 봅니다. 깨졌거나 암호가 걸렸으면 UnreadableFileError를 던집니다. (IN-07) */
export async function openFile(name: string, bytes: ArrayBuffer): Promise<OpenedFile> {
  if (bytes.byteLength === 0) throw new UnreadableFileError('empty')
  if (typeOf(name) === 'pdf') return openPdf(bytes)
  const text = decodeMarkdown(bytes)
  return { type: 'md', pageCount: 1, readPreview: async () => null, readPages: async () => [text] }
}
