import { useState, type FormEvent } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Availability } from '@/lib/ai/contract'
import type { ExcludeReason, ScreenedFiles } from '@/lib/import/files'
import type { ImportMode } from '@/lib/import/import-files'
import { cn } from '@/lib/utils'

interface Props {
  /** 거른 파일. 없으면 창을 닫습니다. */
  files: ScreenedFiles | null
  /** AI를 쓸 수 있는지. 확인 중이면 null입니다. */
  availability: Availability | null
  onUnlock: (key: string) => Promise<'ok' | 'wrong' | 'failed'>
  onClose: () => void
  onImport: (files: ScreenedFiles, mode: ImportMode) => void
}

const EXCLUDE_TEXT: Record<ExcludeReason, string> = {
  unsupported: '지원하지 않아 제외',
  too_large: '20MB가 넘어 제외',
  too_many: '30개를 넘어 제외',
}

export function AddDialog({ files, availability, onUnlock, onClose, onImport }: Props) {
  const offersAi = availability !== 'region' && availability !== 'off'

  const choose = (mode: ImportMode) => {
    if (files) onImport(files, mode)
    onClose()
  }

  return (
    <Dialog.Root open={files !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-bg/70" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100vh-32px)] w-[calc(100vw-32px)] max-w-[560px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-line bg-raise p-6 text-text">
          <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
            <Dialog.Title className="text-xl leading-tight font-bold">
              문서 {files?.accepted.length ?? 0}개를 어떻게 넣을까요?
            </Dialog.Title>
            <Dialog.Close
              aria-label="닫기"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-sub hover:bg-hover hover:text-text"
            >
              <X className="size-4" aria-hidden />
            </Dialog.Close>
          </div>

          <ul className="thin-scroll flex max-h-[30vh] flex-col gap-1.5 overflow-y-auto border-b border-line py-4 text-[13px]">
            {files?.accepted.map((file, i) => (
              <li key={i} className="truncate text-text">
                {file.name}
              </li>
            ))}
            {files?.excluded.map((file, i) => (
              <li key={i} className="flex items-center justify-between gap-3 text-faint">
                <span className="truncate">{file.name}</span>
                <span className="shrink-0 text-xs">{EXCLUDE_TEXT[file.reason]}</span>
              </li>
            ))}
          </ul>

          <Dialog.Description className="py-4 text-[13px] leading-relaxed text-sub">
            {offersAi ? (
              <>
                AI로 태그를 붙이면 문서 앞부분의 글자가 구글 제미나이로 전송됩니다. 무료 버전이라 구글이 제품 개선에
                쓰고, 사람이 읽을 수도 있습니다.{' '}
                <strong className="font-semibold text-text">
                  미공개 논문, 개인정보, 비밀 자료는 &apos;AI 없이 넣기&apos;를 고르세요.
                </strong>
              </>
            ) : availability === 'region' ? (
              '지금 접속한 지역에서는 AI 태그를 쓸 수 없습니다. 간이 태그를 붙입니다.'
            ) : (
              '지금은 AI 태그를 쓸 수 없습니다. 간이 태그를 붙입니다.'
            )}
          </Dialog.Description>

          <div className={cn('grid gap-3', offersAi && 'sm:grid-cols-2')}>
            {offersAi && (
              <button
                type="button"
                disabled={availability !== 'ready'}
                onClick={() => choose('ai')}
                className="rounded-md border border-rose bg-rose p-4 text-left text-rose-ink transition-colors hover:bg-pink disabled:cursor-not-allowed disabled:border-line disabled:bg-hover disabled:text-sub"
              >
                <span className="block text-[15px] font-bold">AI로 태그 붙이기</span>
                <span className="mt-1 block text-xs">
                  {availability === 'ready'
                    ? '앞부분 1만 자를 제미나이로 보냄'
                    : availability === 'locked'
                      ? '접근 키를 넣으면 쓸 수 있음'
                      : '쓸 수 있는지 확인하는 중'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => choose('rule')}
              className="rounded-md border border-rose bg-transparent p-4 text-left text-text transition-colors hover:bg-hover"
            >
              <span className="block text-[15px] font-bold">AI 없이 넣기</span>
              <span className="mt-1 block text-xs text-sub">브라우저 안에서 간이 태그만 붙임</span>
            </button>
          </div>
          {availability === 'locked' && <AccessKeyForm onUnlock={onUnlock} />}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const UNLOCK_ERROR = {
  wrong: '접근 키가 맞지 않습니다',
  failed: '접근 키를 확인하지 못했습니다. 잠시 뒤 다시 해 주세요',
}

/** 로그인이 생기기 전까지 만드는 사람만 AI를 쓰게 하는 칸입니다. 페이즈 6B에서 없앱니다. */
function AccessKeyForm({ onUnlock }: Pick<Props, 'onUnlock'>) {
  const [key, setKey] = useState('')
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setChecking(true)
    setError(null)
    const result = await onUnlock(key)
    if (result !== 'ok') setError(UNLOCK_ERROR[result])
    setChecking(false)
  }

  return (
    <form onSubmit={submit} className="mt-4 border-t border-line pt-4">
      <label htmlFor="access-key" className="text-xs text-sub">
        접근 키 (시험 기간에만 필요합니다)
      </label>
      <div className="mt-1.5 flex gap-2">
        <input
          id="access-key"
          type="password"
          autoComplete="off"
          value={key}
          onChange={(event) => setKey(event.target.value)}
          aria-invalid={error !== null}
          aria-describedby="access-key-error"
          className="h-9 min-w-0 flex-1 rounded-md border border-line bg-bg px-3 text-[13px] text-text focus-visible:border-rose focus-visible:outline-none"
        />
        <Button
          type="submit"
          variant="outline"
          disabled={checking || key.trim() === ''}
          className="h-9 rounded-md border-line bg-transparent px-4 text-xs text-text hover:bg-hover"
        >
          확인
        </Button>
      </div>
      <p id="access-key-error" role="alert" className="mt-1.5 text-xs text-accent-text">
        {error}
      </p>
    </form>
  )
}
