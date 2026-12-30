import { useState } from 'react'
import { Menu } from '@base-ui/react/menu'
import { CircleUserRound } from 'lucide-react'

interface Props {
  email: string
  picture: string | null
  onLogout: () => void
  onDelete: () => void
}

export function AccountMenu({ email, picture, onLogout, onDelete }: Props) {
  const [broken, setBroken] = useState(false)
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label="계정"
        className="inline-flex size-8 items-center justify-center rounded-md text-sub hover:bg-hover hover:text-text"
      >
        {picture && !broken ? (
          <img
            src={picture}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setBroken(true)}
            className="size-7 rounded-full object-cover"
          />
        ) : (
          <CircleUserRound className="size-4" aria-hidden />
        )}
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
            <Menu.Item
              render={<a href="/privacy" target="_blank" rel="noreferrer" />}
              className="block cursor-pointer rounded-md px-3 py-2 outline-none data-[highlighted]:bg-hover"
            >
              개인정보 안내
            </Menu.Item>
            <Menu.Item
              onClick={onDelete}
              className="cursor-pointer rounded-md px-3 py-2 text-accent-text outline-none data-[highlighted]:bg-hover"
            >
              계정 지우기
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
