import { CircleCheck, TriangleAlert, X } from 'lucide-react'
import type { ToastData } from '@/lib/documents/use-documents'

interface Props {
  toast: ToastData | null
  onDismiss: () => void
}

export function Toast({ toast, onDismiss }: Props) {
  return (
    <div className="pointer-events-none fixed right-0 bottom-10 left-0 z-30 flex justify-center px-4">
      {toast && (
        <div
          key={toast.id}
          role="status"
          className="pointer-events-auto flex max-w-[560px] animate-[toast-in_0.2s_ease-out] items-start gap-3 rounded-xl border border-line bg-raise py-3 pr-2 pl-4 text-[13px] text-text"
        >
          {toast.tone === 'done' ? (
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-accent-text" aria-hidden />
          ) : (
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-accent-text" aria-hidden />
          )}
          <p className="leading-relaxed text-pretty">{toast.message}</p>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="알림 닫기"
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-text"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </div>
      )}
    </div>
  )
}
