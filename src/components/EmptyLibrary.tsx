import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** 문서가 하나도 없을 때 문서와 그래프 자리에 보여 줍니다. (화면 9번) */
export function EmptyLibrary({ onAdd, onAddFromDrive }: { onAdd: () => void; onAddFromDrive: (() => void) | null }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
      <Download className="size-8 text-mauve" aria-hidden />
      <h2 className="mt-5 text-lg font-bold">아직 문서가 없습니다</h2>
      <p className="mt-2 text-[13px] text-sub">PDF나 MD 파일을 끌어다 놓으세요. 폴더째 놓아도 됩니다.</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Button
          onClick={onAdd}
          className="h-10 rounded-md bg-rose px-5 text-[13px] font-semibold text-rose-ink hover:bg-pink"
        >
          {onAddFromDrive ? '이 PC에서 고르기' : '문서 넣기'}
        </Button>
        {onAddFromDrive && (
          <Button
            variant="outline"
            onClick={onAddFromDrive}
            className="h-10 rounded-md border-line bg-transparent px-5 text-[13px] text-text hover:bg-hover"
          >
            구글 드라이브에서 고르기
          </Button>
        )}
      </div>
    </div>
  )
}
