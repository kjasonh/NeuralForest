import { Menu } from '@base-ui/react/menu'
import { CircleUserRound } from 'lucide-react'

interface Props {
  email: string
  onLogout: () => void
}

export function AccountMenu({ email, onLogout }: Props) {
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label="계정"
        className="inline-flex size-8 items-center justify-center rounded-md text-sub hover:bg-hover hover:text-text"
      >
        <CircleUserRound className="size-4" aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={6} className="z-40">
          <Menu.Popup className="min-w-[220px] rounded-xl border border-line bg-raise p-1.5 text-[13px] text-text outline-none">
            <p className="border-b border-line px-3 pt-1.5 pb-2.5 text-xs break-all text-sub">{email}</p>
            <Menu.Item
              onClick={onLogout}
              className="mt-1.5 cursor-pointer rounded-md px-3 py-2 outline-none data-[highlighted]:bg-hover"
            >
              로그아웃
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
