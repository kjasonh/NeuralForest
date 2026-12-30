import { useRef, useState, type ReactNode } from 'react'
import { AlertDialog } from '@base-ui/react/alert-dialog'

interface Props {
  title: string
  children: ReactNode
  /** 지우는 버튼의 글 */
  confirmLabel: string
  /** 실패하면 false를 돌려줍니다. 그때는 창을 닫지 않습니다. */
  onConfirm: () => Promise<boolean>
  onClose: () => void
}

/** 되돌릴 수 없는 일을 하기 전에 무엇이 지워지고 무엇이 남는지 알립니다. */
export function ConfirmDialog({ title, children, confirmLabel, onConfirm, onClose }: Props) {
  const cancel = useRef<HTMLButtonElement>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')

  const confirm = async () => {
    setState('busy')
    if (await onConfirm()) onClose()
    else setState('failed')
  }

  return (
    <AlertDialog.Root open onOpenChange={(open) => !open && state !== 'busy' && onClose()}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-40 bg-bg/70" />
        <AlertDialog.Popup
          initialFocus={cancel}
          className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100vh-32px)] w-[calc(100vw-32px)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-line bg-raise p-6 text-text"
        >
          <AlertDialog.Title className="text-lg leading-snug font-bold [overflow-wrap:anywhere]">{title}</AlertDialog.Title>
          <AlertDialog.Description render={<div />} className="mt-3 flex flex-col gap-2 text-[13px] leading-relaxed text-sub">
            {children}
          </AlertDialog.Description>
          {state === 'failed' && (
            <p role="alert" className="mt-3 text-[13px] text-accent-text">
              지우지 못했습니다. 다시 눌러 주세요
            </p>
          )}
          <div className="mt-6 flex justify-end gap-2">
            <AlertDialog.Close
              ref={cancel}
              disabled={state === 'busy'}
              className="h-10 rounded-md border border-line px-4 text-[13px] text-text hover:bg-hover disabled:opacity-60"
            >
              취소
            </AlertDialog.Close>
            <button
              type="button"
              disabled={state === 'busy'}
              onClick={confirm}
              className="h-10 rounded-md bg-rose px-4 text-[13px] font-semibold text-rose-ink hover:bg-pink disabled:opacity-60"
            >
              {state === 'busy' ? '지우는 중' : confirmLabel}
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
