import { CircleCheck, TriangleAlert, X } from 'lucide-react'
import type { ToastData } from '@/lib/documents/use-documents'

interface Props {
  toasts: ToastData[]
  onDismiss: (id: number) => void
}

/** 오른쪽 아래에 쌓이고, 닫을 때까지 남는 알림입니다. (PRD 8장) */
export function ToastList({ toasts, onDismiss }: Props) {
  return (
    <div
      role="status"
      className="thin-scroll pointer-events-none fixed right-5 bottom-24 z-30 flex max-h-[60vh] w-[380px] flex-col gap-2 overflow-y-auto"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto flex shrink-0 animate-[toast-in_0.2s_ease-out] items-start gap-3 rounded-xl border border-line bg-raise py-3 pr-2 pl-4 text-[13px] text-text"
        >
          {toast.tone === 'done' ? (
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-accent-text" aria-hidden />
          ) : (
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-accent-text" aria-hidden />
          )}
          <div className="min-w-0 flex-1 leading-relaxed">
            <p className="text-pretty">{toast.message}</p>
            {toast.details.map((detail, i) => (
              <p key={i} className="text-xs break-words text-sub">
                {detail}
              </p>
            ))}
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  onDismiss(toast.id)
                  toast.action?.run()
                }}
                className="mt-2 h-8 rounded-md border border-line px-3 text-xs text-text hover:bg-hover"
              >
                {toast.action.label}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="알림 닫기"
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-text"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </div>
      ))}
    </div>
  )
}
