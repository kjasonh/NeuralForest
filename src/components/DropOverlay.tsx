import { useEffect, useState } from 'react'
import { FileUp } from 'lucide-react'

/** 파일을 끌어다 놓으면 넣기 창을 엽니다. 체험판이라 실제 파일은 읽지 않습니다. */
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
    <div
      aria-hidden
      className="pointer-events-none fixed inset-3 z-50 flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-rose bg-bg/85 text-accent-text"
    >
      <FileUp className="size-8" />
      <p className="text-base font-semibold">여기에 놓으면 문서를 넣을 수 있습니다</p>
    </div>
  )
}
