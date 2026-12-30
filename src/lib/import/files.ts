import type { DocType } from '@/lib/documents/types'

export const MAX_FILE_MB = 100
export const MAX_FILES = 30
export const MAX_BYTES = MAX_FILE_MB * 1024 * 1024

/** 구글 드라이브에서 고른 파일. 넣을 때 내용을 받습니다. (IN-09) */
export interface DriveFile {
  driveFileId: string
  name: string
  /** 알 수 없으면 0 */
  size: number
}
export type Incoming = File | DriveFile

export type ExcludeReason = 'duplicate' | 'unsupported' | 'too_large' | 'too_many'

export interface ExcludedFile {
  name: string
  reason: ExcludeReason
}

export interface ScreenedFiles {
  accepted: Incoming[]
  excluded: ExcludedFile[]
}

export function typeOf(fileName: string): DocType | null {
  const extension = /\.(pdf|md)$/i.exec(fileName)?.[1].toLowerCase()
  return extension === 'pdf' || extension === 'md' ? extension : null
}

/** 제목은 파일 이름에서 확장자를 뺀 것입니다. 맥에서 만든 이름의 한글도 한 글자로 합칩니다. (IN-06) */
export const titleOf = (fileName: string) => fileName.normalize('NFC').replace(/\.(pdf|md)$/i, '')

/** 형식, 크기, 개수 순서로 거릅니다. 이미 연결한 드라이브 파일은 개수에 넣지 않습니다. (IN-01, IN-02, IN-09) */
export function screenFiles(files: Incoming[], linked: ReadonlySet<string> = new Set()): ScreenedFiles {
  const accepted: Incoming[] = []
  const excluded: ExcludedFile[] = []
  for (const file of files) {
    const reason: ExcludeReason | null =
      typeOf(file.name) === null
        ? 'unsupported'
        : 'driveFileId' in file && linked.has(file.driveFileId)
          ? 'duplicate'
          : file.size > MAX_BYTES
          ? 'too_large'
          : accepted.length >= MAX_FILES
            ? 'too_many'
            : null
    if (reason) excluded.push({ name: file.name, reason })
    else accepted.push(file)
  }
  return { accepted, excluded }
}

const readBatch = (reader: FileSystemDirectoryReader) =>
  new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))

async function filesIn(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) {
    return new Promise((resolve) =>
      (entry as FileSystemFileEntry).file(
        (file) => resolve([file]),
        () => resolve([]),
      ),
    )
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader()
  const files: File[] = []
  // 브라우저가 한 번에 100개씩만 주므로 빌 때까지 읽습니다.
  for (;;) {
    const batch = await readBatch(reader).catch(() => [])
    if (batch.length === 0) return files
    for (const child of batch) files.push(...(await filesIn(child)))
  }
}

/** 끌어다 놓은 파일과 폴더(하위 폴더 포함)를 펼칩니다. 놓은 순간에 바로 불러야 합니다. */
export async function filesFromDrop(data: DataTransfer): Promise<File[]> {
  // 이벤트가 끝나면 항목을 읽을 수 없으므로, 기다리기 전에 모두 꺼냅니다.
  const sources = [...data.items]
    .filter((item) => item.kind === 'file')
    .map((item) => item.webkitGetAsEntry?.() ?? item.getAsFile())
  const files: File[] = []
  for (const source of sources) {
    if (!source) continue
    if (source instanceof File) files.push(source)
    else files.push(...(await filesIn(source)))
  }
  return files
}
