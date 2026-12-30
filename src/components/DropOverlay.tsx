import { useEffect, useState } from 'react'
import { FileUp } from 'lucide-react'
import { MAX_FILE_MB, MAX_FILES } from '@/lib/import/files'

interface Props {
  onDrop: (data: DataTransfer) => void
  /** 다른 창이 떠 있으면 새로 받지 않습니다. */
  disabled: boolean
}

/** 파일이나 폴더를 끌고 오면 화면 전체가 놓는 자리로 바뀝니다. (화면 5번) */
export function DropOverlay({ onDrop, disabled }: Props) {
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false

    const enter = (e: DragEvent) => {
      if (!hasFiles(e) || disabled) return
      depth++
      setDragging(true)
    }
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      if (disabled && e.dataTransfer) e.dataTransfer.dropEffect = 'none'
    }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth = 0
      setDragging(false)
      if (!disabled && e.dataTransfer) onDrop(e.dataTransfer)
    }

    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [onDrop, disabled])

  if (!dragging) return null
  return (
    // 화면 전체를 덮어, PDF 위에 놓아도 브라우저가 파일을 열지 않고 앱이 받게 합니다.
    <div aria-hidden className="fixed inset-0 z-50 p-3">
      <div className="flex h-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-rose bg-bg/90 text-accent-text">
        <FileUp className="size-8" />
        <p className="text-lg font-bold text-text">여기에 놓으면 보관함에 들어갑니다</p>
        <p className="text-[13px] text-sub">
          PDF, MD 파일이나 폴더. 파일 하나에 {MAX_FILE_MB}MB, 한 번에 {MAX_FILES}개까지
        </p>
      </div>
    </div>
  )
}
