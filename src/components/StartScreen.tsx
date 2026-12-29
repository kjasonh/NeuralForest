import dynamic from 'next/dynamic'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { EXAMPLE_LINKS, EXAMPLE_NODES } from '@/lib/example-graph'
import type { Theme } from '@/lib/theme'

const GraphCanvas = dynamic(() => import('@/components/GraphCanvas').then((m) => m.GraphCanvas), {
  ssr: false,
})

// 페이즈 6까지 로그인 버튼 자리에 개발용 "샘플 열기"를 둡니다. 개인정보 안내 링크도 그때 안내 페이지와 함께 넣습니다.
interface Props {
  theme: Theme
  onToggleTheme: () => void
  onOpenSamples: () => void
  loading: boolean
  failed: boolean
}

export function StartScreen({ theme, onToggleTheme, onOpenSamples, loading, failed }: Props) {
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
        <GraphCanvas nodes={EXAMPLE_NODES} links={EXAMPLE_LINKS} theme={theme} decorative fitPadding={70} />
      </div>

      <main className="relative z-10 flex h-full flex-col justify-center px-6 sm:px-12 lg:pl-[101px]">
        <div className="max-w-[440px]">
          <h1 className="text-[44px] leading-tight font-bold tracking-tight text-balance">NeuralForest</h1>
          <p className="mt-4 text-[17px] leading-relaxed text-sub text-pretty">
            문서를 넣으면 AI가 태그를 붙이고,
            <br />
            비슷한 문서끼리 그래프로 이어 줍니다.
          </p>
          <Button
            onClick={onOpenSamples}
            disabled={loading}
            className="mt-8 h-12 rounded-md bg-rose px-7 text-[15px] font-semibold text-rose-ink hover:bg-pink"
          >
            샘플 열기
          </Button>
          {failed && (
            <p role="alert" className="mt-3 text-[13px] text-accent-text">
              샘플을 불러오지 못했습니다. 다시 눌러 주세요.
            </p>
          )}

          <ul className="mt-8 flex flex-col gap-2 border-t border-line pt-6 text-[13px] leading-relaxed text-sub">
            <li>원본은 내 구글 드라이브에, 뽑은 글자와 태그는 서버에 저장됩니다.</li>
            <li>AI 태그를 고르면 문서의 글자 일부가 구글 제미나이로 전송됩니다.</li>
            <li>만 18세 이상만 사용할 수 있습니다.</li>
          </ul>
        </div>
      </main>
    </div>
  )
}
