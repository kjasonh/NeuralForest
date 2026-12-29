import dynamic from 'next/dynamic'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { buildLinks, SAMPLE_DOCS } from '@/lib/documents'
import type { Theme } from '@/lib/theme'

const GraphCanvas = dynamic(() => import('@/components/GraphCanvas').then((m) => m.GraphCanvas), {
  ssr: false,
})

const LINKS = buildLinks(SAMPLE_DOCS)

interface Props {
  theme: Theme
  onToggleTheme: () => void
  onStart: () => void
}

export function StartScreen({ theme, onToggleTheme, onStart }: Props) {
  return (
    <div className="relative h-full overflow-hidden bg-bg">
      <ThemeToggle
        theme={theme}
        onToggle={onToggleTheme}
        showLabel
        className="absolute top-5 right-6 z-10"
      />

      <div
        aria-hidden
        className="absolute inset-y-0 right-0 hidden w-[64%] md:block"
      >
        <GraphCanvas docs={SAMPLE_DOCS} links={LINKS} theme={theme} decorative fitPadding={70} />
      </div>

      <main className="relative z-10 flex h-full flex-col justify-center px-6 sm:px-12 lg:pl-[101px]">
        <div className="max-w-[440px]">
          <h1 className="text-[44px] leading-tight font-bold tracking-tight text-balance">문서 보관함</h1>
          <p className="mt-4 text-[17px] leading-relaxed text-sub text-pretty">
            문서를 넣으면 AI가 태그를 붙이고,
            <br />
            비슷한 문서끼리 그래프로 이어 줍니다.
          </p>
          <Button
            onClick={onStart}
            className="mt-8 h-12 rounded-md bg-rose px-7 text-[15px] font-semibold text-rose-ink hover:bg-pink"
          >
            체험 시작하기
          </Button>

          <ul className="mt-8 flex flex-col gap-2 border-t border-line pt-6 text-[13px] leading-relaxed text-sub">
            <li>체험판입니다. 넣은 문서는 저장되지 않으며, 새로고침하면 사라집니다.</li>
            <li>AI 태그를 고르면 문서의 글자 일부가 구글 제미나이로 전송됩니다.</li>
            <li>만 18세 이상만 사용할 수 있습니다.</li>
          </ul>
        </div>
      </main>
    </div>
  )
}
