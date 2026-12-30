import dynamic from 'next/dynamic'
import Link from 'next/link'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { EXAMPLE_LINKS, EXAMPLE_NODES } from '@/lib/example-graph'
import type { LibraryStatus } from '@/lib/documents/use-documents'
import type { Theme } from '@/lib/theme'
import { cn } from '@/lib/utils'

const GraphCanvas = dynamic(() => import('@/components/GraphCanvas').then((m) => m.GraphCanvas), {
  ssr: false,
})

const MAIN_BUTTON = 'h-12 rounded-md bg-rose px-7 text-[15px] font-semibold text-rose-ink hover:bg-pink'

const LOGIN_ERROR: Record<string, string> = {
  failed: '로그인하지 못했습니다. 다시 눌러 주세요.',
  drive_denied: '원본을 저장하려면 구글 드라이브 권한이 필요합니다. 다시 로그인하면서 권한을 허용해 주세요.',
  not_allowed: '지금은 허용한 계정만 가입할 수 있습니다. 로그인하지 않고 "체험해 보기"로 둘러볼 수 있습니다.',
  deleted: '계정과 서버에 저장한 기록을 모두 지웠습니다. 원본은 내 구글 드라이브에 그대로 있습니다.',
}

interface Props {
  theme: Theme
  onToggleTheme: () => void
  onOpenSamples: () => void
  onRetry: () => void
  status: LibraryStatus
  /** 로그인하고 돌아왔을 때 주소에 붙은 실패 이유 */
  loginError: string | null
}

export function StartScreen({ theme, onToggleTheme, onOpenSamples, onRetry, status, loginError }: Props) {
  const busy = status === 'checking' || status === 'loading'
  const error =
    status === 'library_error'
      ? '보관함을 열지 못했습니다. 잠시 뒤 다시 열어 주세요.'
      : status === 'samples_error'
        ? '체험용 문서를 불러오지 못했습니다. 다시 눌러 주세요.'
        : loginError && (LOGIN_ERROR[loginError] ?? LOGIN_ERROR.failed)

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
        {/* 로그인한 사람은 바로 보관함으로 가므로 장식을 받지 않습니다. */}
        {status !== 'checking' && (
          <GraphCanvas nodes={EXAMPLE_NODES} links={EXAMPLE_LINKS} theme={theme} decorative fitPadding={70} />
        )}
      </div>

      <main className="relative z-10 flex h-full flex-col justify-center px-6 sm:px-12 lg:pl-[101px]">
        <div className="max-w-[440px]">
          <img src="/logo.png" alt="" width={72} height={72} className="mb-5" />
          <h1 className="text-[44px] leading-tight font-bold tracking-tight text-balance">NeuralForest</h1>
          <p className="mt-4 text-[17px] leading-relaxed text-sub text-pretty">
            문서를 넣으면 AI가 태그를 붙이고,
            <br />
            비슷한 문서끼리 그래프로 이어 줍니다.
          </p>
          <div className="mt-8 flex h-12 items-center gap-3">
            {busy ? (
              <p role="status" className="text-[15px] text-sub">
                여는 중입니다
              </p>
            ) : (
              <>
                {status === 'library_error' ? (
                  <Button onClick={onRetry} className={MAIN_BUTTON}>
                    다시 열기
                  </Button>
                ) : (
                  // 다른 사이트로 나가는 주소라 화면 이동이 아니라 보통 링크로 엽니다.
                  <a href="/api/auth/login" className={cn('inline-flex items-center', MAIN_BUTTON)}>
                    구글로 로그인
                  </a>
                )}
                <Button
                  variant="outline"
                  onClick={onOpenSamples}
                  className="h-12 rounded-md border-line bg-transparent px-5 text-[15px] text-text hover:bg-hover"
                >
                  체험해 보기
                </Button>
              </>
            )}
          </div>
          {!busy && error && (
            <p role="alert" className="mt-3 text-[13px] leading-relaxed text-accent-text">
              {error}
            </p>
          )}

          <ul className="mt-8 flex flex-col gap-2 border-t border-line pt-6 text-[13px] leading-relaxed text-sub">
            <li>원본은 내 구글 드라이브에, 뽑은 글자, 태그, 한 줄 설명, PDF 첫 쪽 그림은 서버에 저장됩니다.</li>
            <li>AI 태그를 고르면 문서의 글자 일부가 구글 제미나이로 전송됩니다.</li>
            <li>체험해 보기는 로그인 없이 예시 문서로 써 보는 것이고, 아무것도 저장하지 않습니다.</li>
          </ul>
          <Link
            href="/privacy"
            prefetch={false}
            className="mt-4 inline-block text-[13px] text-accent-text underline underline-offset-4"
          >
            개인정보 안내
          </Link>
        </div>
      </main>
    </div>
  )
}
