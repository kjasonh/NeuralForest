import { Dialog } from '@base-ui/react/dialog'
import { X } from 'lucide-react'
import type { Availability } from '@/lib/ai/contract'
import type { ImportMode } from '@/lib/documents/types'
import { MAX_FILE_MB, type ExcludeReason, type ScreenedFiles } from '@/lib/import/files'
import { cn } from '@/lib/utils'

interface Props {
  /** 거른 파일. 없으면 창을 닫습니다. */
  files: ScreenedFiles | null
  /** AI를 쓸 수 있는지. 확인 중이면 null입니다. */
  availability: Availability | null
  /** 로그인해서 서버와 드라이브에 저장되는지 */
  persistent: boolean
  onClose: () => void
  onImport: (files: ScreenedFiles, mode: ImportMode) => void
}

const EXCLUDE_TEXT: Record<ExcludeReason, string> = {
  unsupported: '지원하지 않아 제외',
  duplicate: '이미 있어 건너뜀',
  too_large: `${MAX_FILE_MB}MB가 넘어 제외`,
  too_many: '30개를 넘어 제외',
}

export function AddDialog({ files, availability, persistent, onClose, onImport }: Props) {
  const fromDrive = files?.accepted.some((file) => 'driveFileId' in file) ?? false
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
                AI로 태그를 붙이면 문서 앞부분과 차례의 글자가 구글 제미나이로 전송됩니다. 무료 버전이라 구글이 제품 개선에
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
                    ? '앞부분과 차례 등 4천 자까지 제미나이로 보냄'
                    : availability === 'locked'
                      ? '로그인하면 쓸 수 있음'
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
          {persistent && (
            <p className="mt-4 text-xs leading-relaxed text-sub">
              뽑은 글자, 태그, 한 줄 설명, PDF 첫 쪽 그림은 서버에 저장됩니다.{' '}
              {fromDrive ? '원본은 드라이브의 지금 자리에 그대로 둡니다.' : '원본은 내 구글 드라이브에 저장됩니다.'}
            </p>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
