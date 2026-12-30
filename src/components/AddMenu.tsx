import { Menu } from '@base-ui/react/menu'
import { FolderOpen, Monitor, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'

interface Props {
  onAdd: () => void
  /** 로그인하지 않았으면 null이고, 그때는 누르면 바로 이 PC의 파일을 고릅니다. */
  onAddFromDrive: (() => void) | null
  /** 드라이브의 파일 선택 창을 불러오는 중인지 */
  opening: boolean
  className?: string
}

const ITEM = 'flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2.5 outline-none data-[highlighted]:bg-hover'

export function AddMenu({ onAdd, onAddFromDrive, opening, className }: Props) {
  const style = cn(
    'inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-rose px-4 text-[13px] font-semibold whitespace-nowrap text-rose-ink hover:bg-pink disabled:opacity-60',
    className,
  )
  const label = (
    <>
      <Plus className="size-4" aria-hidden />
      {opening ? '드라이브 여는 중' : '문서 넣기'}
    </>
  )
  if (!onAddFromDrive) {
    return (
      <button type="button" onClick={onAdd} className={style}>
        {label}
      </button>
    )
  }
  return (
    <Menu.Root>
      <Menu.Trigger disabled={opening} className={style}>
        {label}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={6} className="z-40">
          <Menu.Popup className="min-w-[220px] rounded-xl border border-line bg-raise p-1.5 text-[13px] text-text outline-none">
            <Menu.Item onClick={onAdd} className={ITEM}>
              <Monitor className="size-4 text-sub" aria-hidden />이 PC에서 고르기
            </Menu.Item>
            <Menu.Item onClick={onAddFromDrive} className={ITEM}>
              <FolderOpen className="size-4 text-sub" aria-hidden />
              구글 드라이브에서 고르기
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
