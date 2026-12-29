import { Contrast } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Theme } from '@/lib/theme'
import { cn } from '@/lib/utils'

interface Props {
  theme: Theme
  onToggle: () => void
  showLabel?: boolean
  className?: string
}

export function ThemeToggle({ theme, onToggle, showLabel = false, className }: Props) {
  const label = theme === 'dark' ? '다크' : '라이트'
  return (
    <Button
      variant="outline"
      onClick={onToggle}
      aria-label={`화면 색 바꾸기. 지금은 ${label} 모드`}
      className={cn(
        'rounded-md border-line bg-transparent text-sub hover:bg-hover hover:text-text',
        showLabel ? 'h-9 gap-2 px-3' : 'size-8 border-transparent',
        className,
      )}
    >
      <Contrast aria-hidden />
      {showLabel && <span className="text-xs">{label}</span>}
    </Button>
  )
}
