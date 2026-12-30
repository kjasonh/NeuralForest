import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { MarkdownBody } from '@/components/MarkdownBody'
import type { Doc } from '@/lib/documents/types'
import { DriveError } from '@/lib/drive/client'
import { cn } from '@/lib/utils'

const noSubscription = () => () => {}

interface LoadPages {
  doc: Doc
  onLoadPages: (docId: string) => Promise<void>
}

export const ScanNote = () => (
  <div className="mx-auto w-full max-w-[600px] px-4 pt-4">
    <Note>글자를 읽을 수 없는 문서입니다. 제목과 직접 붙인 태그로만 찾을 수 있습니다</Note>
  </div>
)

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

export function MarkdownPages({ doc, onLoadPages }: LoadPages) {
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

interface OriginalProps {
  doc: Doc
  /** 다 커진 뒤에만 원본을 겹칩니다. 여는 움직임이 원본을 기다리지 않습니다. */
  opened: boolean
  onOpenOriginal: (doc: Pick<Doc, 'id' | 'file' | 'driveFileId'>) => Promise<string>
}

/** 첫 쪽 그림 위에 원본을 겹칩니다. 문서가 바뀌면 새로 만듭니다. */
export function PdfOriginal({ doc, opened, onOpenOriginal }: OriginalProps) {
  const [address, setAddress] = useState(doc.file)
  const missing = !doc.file && !doc.driveFileId
  const { file, id, driveFileId } = doc
  const load = useCallback(
    async () => setAddress(await onOpenOriginal({ file, id, driveFileId })),
    [file, id, driveFileId, onOpenOriginal],
  )
  const { error, retry } = useLoad(address !== '' || missing, load)
  if (!opened) return null

  if (!missing && address) return <PdfView title={doc.title} address={address} />
  return (
    <div className="absolute inset-x-0 top-0 mx-auto w-full max-w-[600px] p-4">
      {missing ? (
        <Note>{UNSAVED}</Note>
      ) : !error ? (
        <p role="status" className="mx-auto w-max rounded-md border border-line bg-raise px-3 py-2 text-xs text-sub">
          원본을 불러오는 중입니다
        </p>
      ) : error instanceof DriveError && error.reason === 'disconnected' ? (
        <Note
          action={
            <a href="/api/auth/login" className={ACTION}>
              구글로 로그인
            </a>
          }
        >
          구글 드라이브 연결이 끊겼습니다. 원본을 열려면 다시 로그인해 주세요
        </Note>
      ) : (
        <LoadFailed onRetry={retry} />
      )}
    </div>
  )
}

/** 마우스가 PDF를 벗어난 뒤 이만큼 기다렸다가 키보드를 돌려받습니다. 끌어서 고른 글자를 바로 복사할 수 있게 둔 시간입니다. */
const TAKE_BACK_WAIT = 700

/** 브라우저에 들어 있는 PDF 보기 기능으로 원본을 그대로 보여 줍니다. */
function PdfView({ title, address }: { title: string; address: string }) {
  const [loaded, setLoaded] = useState(false)
  const frame = useRef<HTMLIFrameElement>(null)
  // PDF를 누르면 키보드가 PDF로 넘어가 Esc가 우리 화면에 오지 않습니다. 마우스가 PDF를 벗어나면 닫기 버튼으로 돌려놓습니다.
  // PDF 위에서는 마우스 신호도 오지 않으므로, 신호가 왔다면 벗어난 것입니다.
  useEffect(() => {
    let timer = 0
    const takeBack = () => {
      timer = 0
      if (frame.current === null || document.activeElement !== frame.current) return
      frame.current.closest('[role=dialog]')?.querySelector<HTMLElement>('[data-close]')?.focus({ preventScroll: true })
    }
    const onMove = () => {
      if (!timer && frame.current !== null && document.activeElement === frame.current) {
        timer = window.setTimeout(takeBack, TAKE_BACK_WAIT)
      }
    }
    window.addEventListener('pointermove', onMove)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pointermove', onMove)
    }
  }, [])
  const canShow = useSyncExternalStore(
    noSubscription,
    () => navigator.pdfViewerEnabled !== false,
    () => true,
  )

  if (!canShow) {
    return (
      <div className="absolute inset-x-0 top-0 mx-auto w-full max-w-[600px] p-4">
        <Note
          action={
            <a href={address} target="_blank" rel="noreferrer" className={ACTION}>
              새 탭에서 열기
            </a>
          }
        >
          이 브라우저에서는 PDF를 바로 볼 수 없습니다
        </Note>
      </div>
    )
  }
  return (
    <iframe
      ref={frame}
      // 옆의 쪽 목록은 접고 본문부터 보여 줍니다.
      src={`${address}#navpanes=0`}
      title={`${title} PDF`}
      onLoad={() => setLoaded(true)}
      className={cn('absolute inset-0 size-full transition-opacity duration-200', loaded ? 'bg-desk' : 'opacity-0')}
    />
  )
}
