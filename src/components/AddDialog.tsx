import { Dialog } from '@base-ui/react/dialog'
import { X } from 'lucide-react'
import { IMPORT_FILES, type ImportMode } from '@/lib/documents/demo-import'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImport: (mode: ImportMode) => void
}

export function AddDialog({ open, onOpenChange, onImport }: Props) {
  const supportedCount = IMPORT_FILES.filter((f) => f.supported).length

  const choose = (mode: ImportMode) => {
    onImport(mode)
    onOpenChange(false)
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-bg/70" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100vh-32px)] w-[calc(100vw-32px)] max-w-[560px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-line bg-raise p-6 text-text">
          <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
            <Dialog.Title className="text-xl leading-tight font-bold">
              문서 {supportedCount}개를 어떻게 넣을까요?
            </Dialog.Title>
            <Dialog.Close
              aria-label="닫기"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-sub hover:bg-hover hover:text-text"
            >
              <X className="size-4" aria-hidden />
            </Dialog.Close>
          </div>

          <ul className="flex flex-col gap-1.5 border-b border-line py-4 text-[13px]">
            {IMPORT_FILES.map((file) => (
              <li
                key={file.name}
                className={`flex items-center justify-between gap-3 ${file.supported ? 'text-text' : 'text-faint'}`}
              >
                <span className="truncate">{file.name}</span>
                {!file.supported && <span className="shrink-0 text-xs">지원하지 않아 제외</span>}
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
              onClick={() => choose('ai')}
              className="rounded-md bg-rose p-4 text-left text-rose-ink transition-colors hover:bg-pink"
            >
              <span className="block text-[15px] font-bold">AI로 태그 붙이기</span>
              <span className="mt-1 block text-xs">앞부분 1만 자를 제미나이로 보냄</span>
            </button>
            <button
              type="button"
              onClick={() => choose('rule')}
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
