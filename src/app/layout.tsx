import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { INITIAL_THEME_SCRIPT } from '@/lib/theme-script'
import './globals.css'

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
    <html lang="ko" className="dark" suppressHydrationWarning>
      <head>
        {/* 글꼴을 기다리지 않도록 맨 앞에 둡니다. */}
        <script dangerouslySetInnerHTML={{ __html: INITIAL_THEME_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  )
}
