import { useEffect, useState } from 'react'
import { FileUp } from 'lucide-react'

/** 파일을 끌어다 놓으면 넣기 창을 엽니다. 페이즈 4까지는 실제 파일을 읽지 않습니다. */
export function DropOverlay({ onDrop }: { onDrop: () => void }) {
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false

    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth++
      setDragging(true)
    }
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth = 0
      setDragging(false)
      onDrop()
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
  }, [onDrop])

  if (!dragging) return null
  return (
    // 화면 전체를 덮어, PDF 위에 놓아도 브라우저가 파일을 열지 않고 앱이 받게 합니다.
    <div aria-hidden className="fixed inset-0 z-50 p-3">
      <div className="flex h-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-rose bg-bg/85 text-accent-text">
        <FileUp className="size-8" />
        <p className="text-base font-semibold">여기에 놓으면 문서를 넣을 수 있습니다</p>
      </div>
    </div>
  )
}
