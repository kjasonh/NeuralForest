import type { Metadata, Viewport } from 'next'
import { IBM_Plex_Sans_KR } from 'next/font/google'
import type { ReactNode } from 'react'
import { INITIAL_THEME_SCRIPT } from '@/lib/theme-script'
import './globals.css'

// 글꼴도 우리 주소에서 받습니다. 한글은 조각이 많아 미리 받지 않고, 화면에 쓰인 글자의 조각만 받습니다.
const plex = IBM_Plex_Sans_KR({
  weight: ['400', '500', '600', '700'],
  preload: false,
  adjustFontFallback: false,
  variable: '--font-plex',
})

export const metadata: Metadata = {
  title: 'NeuralForest',
  description: '문서를 넣으면 AI가 태그를 붙이고, 비슷한 문서끼리 그래프로 이어 주는 문서 보관함',
  // 탭 아이콘은 같은 폴더의 favicon.ico입니다.
  icons: { apple: '/apple-icon.png' },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#1C1B1E',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko" className={`dark ${plex.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: INITIAL_THEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  )
}
