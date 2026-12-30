import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { MarkdownBody } from '@/components/MarkdownBody'
import type { Doc } from '@/lib/documents/types'
import { DriveError } from '@/lib/drive/client'

const noSubscription = () => () => {}

interface Props {
  doc: Doc
  onLoadPages: (docId: string) => Promise<void>
  onOpenOriginal: (doc: Pick<Doc, 'id' | 'file' | 'driveFileId'>) => Promise<string>
}

/** 문서가 바뀌면 새로 만듭니다. (App에서 key로 문서 번호를 줍니다) */
export function Reader({ doc, onLoadPages, onOpenOriginal }: Props) {
  if (doc.type === 'md') {
    return (
      <div className="thin-scroll h-full overflow-y-auto">
        <article className="mx-auto max-w-[720px] px-10 py-12">
          <h2 className="mb-6 text-[30px] leading-tight font-bold text-pretty">{doc.title}</h2>
          <MarkdownPages doc={doc} onLoadPages={onLoadPages} />
        </article>
      </div>
    )
  }

  return (
    <article className="flex h-full flex-col gap-4 px-6 py-6">
      <h2 className="text-2xl leading-tight font-bold text-pretty">{doc.title}</h2>
      {doc.status === 'no_text' && (
        <Note>글자를 읽을 수 없는 문서입니다. 제목과 직접 붙인 태그로만 찾을 수 있습니다</Note>
      )}
      <Original doc={doc} onOpenOriginal={onOpenOriginal} />
    </article>
  )
}

function Note({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div role="note" className="rounded-md border border-mauve bg-raise px-4 py-3 text-[13px] leading-relaxed text-text">
      <p>{children}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

const ACTION = 'inline-flex h-8 items-center rounded-md border border-line px-3 text-xs text-text hover:bg-hover'

const UNSAVED = '저장하다 만 문서입니다. 같은 파일을 다시 넣으면 이어서 저장합니다'

const Loading = () => (
  <p role="status" className="text-[13px] text-sub">
    문서를 불러오는 중입니다
  </p>
)

/** 불러오기를 시작하고 실패를 기억합니다. ready면 부르지 않습니다. */
function useLoad(ready: boolean, load: () => Promise<void>) {
  const [error, setError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (ready) return
    let left = false
    load().catch((reason: unknown) => {
      if (!left) setError(reason ?? new Error())
    })
    return () => {
      left = true
    }
  }, [ready, load, attempt])
  const retry = () => {
    setError(null)
    setAttempt((n) => n + 1)
  }
  return { error, retry }
}

function MarkdownPages({ doc, onLoadPages }: Pick<Props, 'doc' | 'onLoadPages'>) {
  const missing = doc.unsaved === true && doc.pages.length === 0
  const load = useCallback(() => onLoadPages(doc.id), [doc.id, onLoadPages])
  const { error, retry } = useLoad(doc.pages.length > 0 || missing, load)

  if (missing) return <Note>{UNSAVED}</Note>
  if (doc.pages.length > 0) return <MarkdownBody source={doc.pages[0]} />
  if (!error) return <Loading />
  return <LoadFailed onRetry={retry} />
}

const LoadFailed = ({ onRetry }: { onRetry: () => void }) => (
  <Note
    action={
      <button type="button" onClick={onRetry} className={ACTION}>
        다시 시도
      </button>
    }
  >
    문서를 불러오지 못했습니다
  </Note>
)

function Original({ doc, onOpenOriginal }: Pick<Props, 'doc' | 'onOpenOriginal'>) {
  const [address, setAddress] = useState(doc.file)
  const missing = !doc.file && !doc.driveFileId
  const { file, id, driveFileId } = doc
  const load = useCallback(
    async () => setAddress(await onOpenOriginal({ file, id, driveFileId })),
    [file, id, driveFileId, onOpenOriginal],
  )
  const { error, retry } = useLoad(address !== '' || missing, load)

  if (missing) return <Note>{UNSAVED}</Note>
  if (address) return <PdfView title={doc.title} address={address} />
  if (!error) return <Loading />
  if (error instanceof DriveError && error.reason === 'disconnected') {
    return (
      <Note
        action={
          <a href="/api/auth/login" className={ACTION}>
            구글로 로그인
          </a>
        }
      >
        구글 드라이브 연결이 끊겼습니다. 원본을 열려면 다시 로그인해 주세요
      </Note>
    )
  }
  return <LoadFailed onRetry={retry} />
}

/** 브라우저에 들어 있는 PDF 보기 기능으로 원본을 그대로 보여 줍니다. */
function PdfView({ title, address }: { title: string; address: string }) {
  const canShow = useSyncExternalStore(
    noSubscription,
    () => navigator.pdfViewerEnabled !== false,
    () => true,
  )

  if (!canShow) {
    return (
      <p className="text-[13px] leading-relaxed text-sub">
        이 브라우저에서는 PDF를 바로 볼 수 없습니다.{' '}
        <a href={address} target="_blank" rel="noreferrer" className="text-accent-text underline">
          새 탭에서 열기
        </a>
      </p>
    )
  }
  return (
    <iframe
      src={address}
      title={`${title} PDF`}
      className="min-h-0 w-full flex-1 rounded-sm border border-line bg-paper"
    />
  )
}
