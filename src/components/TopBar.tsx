import { PanelLeft, PanelRight, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ThemeToggle } from '@/components/ThemeToggle'
import type { Theme } from '@/lib/theme'
import { cn } from '@/lib/utils'

export type View = 'docs' | 'graph'

interface Props {
  view: View
  onViewChange: (view: View) => void
  leftOpen: boolean
  rightOpen: boolean
  /** 문서가 없으면 오른쪽 패널도 없습니다. */
  hasRightPanel: boolean
  onToggleLeft: () => void
  onToggleRight: () => void
  onAdd: () => void
  theme: Theme
  onToggleTheme: () => void
}

const VIEWS: { id: View; label: string }[] = [
  { id: 'docs', label: '문서' },
  { id: 'graph', label: '그래프' },
]

export function TopBar({
  view,
  onViewChange,
  leftOpen,
  rightOpen,
  hasRightPanel,
  onToggleLeft,
  onToggleRight,
  onAdd,
  theme,
  onToggleTheme,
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
      <h1 className="text-[15px] font-bold">NeuralForest</h1>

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
        <p className="hidden text-xs text-sub min-[1100px]:block">
          <strong className="mr-1.5 font-semibold text-accent-text">개발용</strong>
          저장되지 않으며, 새로고침하면 사라집니다
        </p>
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        <Button
          onClick={onAdd}
          className="h-9 gap-1.5 rounded-md bg-rose px-4 text-[13px] font-semibold text-rose-ink hover:bg-pink"
        >
          <Plus aria-hidden />
          문서 넣기
        </Button>
        {hasRightPanel && (
          <Button
            variant="ghost"
            className={iconButton}
            onClick={onToggleRight}
            aria-label={rightOpen ? '오른쪽 패널 접기' : '오른쪽 패널 펼치기'}
            aria-expanded={rightOpen}
          >
            <PanelRight aria-hidden />
          </Button>
        )}
      </div>
    </header>
  )
}
