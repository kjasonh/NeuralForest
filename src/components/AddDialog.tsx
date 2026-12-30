import { Dialog } from '@base-ui/react/dialog'
import { X } from 'lucide-react'
import type { ExcludeReason, ScreenedFiles } from '@/lib/import/files'

// "AI로 태그 붙이기"는 페이즈 5에서 제미나이를 연결하면서 누를 수 있게 합니다.
interface Props {
  /** 거른 파일. 없으면 창을 닫습니다. */
  files: ScreenedFiles | null
  onClose: () => void
  onImport: (files: ScreenedFiles) => void
}

const EXCLUDE_TEXT: Record<ExcludeReason, string> = {
  unsupported: '지원하지 않아 제외',
  too_large: '20MB가 넘어 제외',
  too_many: '30개를 넘어 제외',
}

export function AddDialog({ files, onClose, onImport }: Props) {
  const choose = () => {
    if (files) onImport(files)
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
            AI로 태그를 붙이면 문서 앞부분의 글자가 구글 제미나이로 전송됩니다. 무료 버전이라 구글이 제품 개선에 쓰고,
            사람이 읽을 수도 있습니다.{' '}
            <strong className="font-semibold text-text">
              미공개 논문, 개인정보, 비밀 자료는 &apos;AI 없이 넣기&apos;를 고르세요.
            </strong>
          </Dialog.Description>

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled
              className="cursor-not-allowed rounded-md border border-line bg-hover p-4 text-left text-sub"
            >
              <span className="block text-[15px] font-bold">AI로 태그 붙이기</span>
              <span className="mt-1 block text-xs">아직 준비 중입니다</span>
            </button>
            <button
              type="button"
              onClick={choose}
              className="rounded-md border border-rose bg-transparent p-4 text-left text-text transition-colors hover:bg-hover"
            >
              <span className="block text-[15px] font-bold">AI 없이 넣기</span>
              <span className="mt-1 block text-xs text-sub">브라우저 안에서 간이 태그만 붙임</span>
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
