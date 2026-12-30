import { PanelLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AddMenu } from '@/components/AddMenu'
import { AccountMenu } from '@/components/AccountMenu'
import { ThemeToggle } from '@/components/ThemeToggle'
import type { Theme } from '@/lib/theme'
import { cn } from '@/lib/utils'

export type View = 'packs' | 'graph'

interface Props {
  view: View
  onViewChange: (view: View) => void
  leftOpen: boolean
  onToggleLeft: () => void
  onAdd: () => void
  onAddFromDrive: (() => void) | null
  openingDrive: boolean
  theme: Theme
  onToggleTheme: () => void
  /** 로그인한 사람의 이메일. 샘플을 보고 있으면 null입니다. */
  email: string | null
  /** 구글 프로필 사진 주소 */
  picture: string | null
  onLogout: () => void
  onDeleteAccount: () => void
}

const VIEWS: { id: View; label: string }[] = [
  { id: 'packs', label: '카드팩' },
  { id: 'graph', label: '그래프' },
]

export function TopBar({
  view,
  onViewChange,
  leftOpen,
  onToggleLeft,
  onAdd,
  onAddFromDrive,
  openingDrive,
  theme,
  onToggleTheme,
  email,
  picture,
  onLogout,
  onDeleteAccount,
}: Props) {
  const iconButton =
    'size-8 rounded-md border-transparent bg-transparent text-sub hover:bg-hover hover:text-text'

  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-side px-3">
      <Button
        variant="ghost"
        className={iconButton}
        onClick={onToggleLeft}
        aria-label={leftOpen ? '왼쪽 패널 접기' : '왼쪽 패널 펼치기'}
        aria-expanded={leftOpen}
      >
        <PanelLeft aria-hidden />
      </Button>
      <h1 className="flex items-center gap-2 text-[15px] font-bold">
        <img src="/logo.png" alt="" width={28} height={28} />
        NeuralForest
      </h1>

      <div role="group" aria-label="보기 전환" className="flex rounded-lg bg-raise p-0.5">
        {VIEWS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={view === item.id}
            onClick={() => onViewChange(item.id)}
            className={cn(
              'h-8 min-w-[68px] rounded-md px-4 text-[13px] font-medium transition-colors',
              view === item.id ? 'bg-hover text-accent-text' : 'text-sub hover:text-text',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="ml-auto flex items-center gap-3">
        {email === null && (
          <>
            <p className="hidden text-xs text-sub min-[1100px]:block">
              <strong className="mr-1.5 font-semibold text-accent-text">체험 중</strong>
              저장되지 않으며, 새로고침하면 사라집니다
            </p>
            <a href="/api/auth/login" className="text-xs whitespace-nowrap text-accent-text underline underline-offset-4">
              구글로 로그인
            </a>
          </>
        )}
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        <AddMenu onAdd={onAdd} onAddFromDrive={onAddFromDrive} opening={openingDrive} />
        {email !== null && <AccountMenu email={email} picture={picture} onLogout={onLogout} onDelete={onDeleteAccount} />}
      </div>
    </header>
  )
}
