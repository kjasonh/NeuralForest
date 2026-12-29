import { useMemo } from 'react'
import { MarkdownBody } from '@/components/MarkdownBody'
import type { Doc } from '@/lib/documents'

/** 읽을 수 없는 스캔 문서를 흉내 내는 손글씨 줄입니다. */
function HandwritingLines() {
  const paths = useMemo(() => {
    const lines: string[] = []
    for (let row = 0; row < 15; row++) {
      const y = 36 + row * 34
      let x = 8
      let d = ''
      let seed = row * 7 + 3
      while (x < 380) {
        seed = (seed * 31 + 11) % 97
        const width = 24 + (seed % 46)
        if (x + width > 392) break
        const lift = 5 + (seed % 7)
        d += `M${x} ${y} q${width * 0.25} ${-lift} ${width * 0.5} 0 t${width * 0.5} ${seed % 2 ? 3 : -3} `
        x += width + 12
      }
      lines.push(d)
    }
    return lines
  }, [])

  return (
    <svg viewBox="0 0 400 540" className="w-full" aria-hidden>
      {paths.map((d, i) => (
        <path
          key={i}
          d={d}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.55}
          strokeWidth={1.6}
          strokeLinecap="round"
        />
      ))}
    </svg>
  )
}

export function Reader({ doc }: { doc: Doc }) {
  if (doc.format === 'MD') {
    return (
      <article key={doc.id} className="mx-auto max-w-[720px] px-10 py-12">
        <h2 className="mb-6 text-[30px] leading-tight font-bold text-pretty">{doc.title}</h2>
        <MarkdownBody source={doc.body} />
      </article>
    )
  }

  return (
    <article key={doc.id} className="mx-auto max-w-[720px] px-10 py-12">
      <h2 className="text-2xl leading-tight font-bold text-pretty">{doc.title}</h2>
      <p className="mt-1.5 mb-6 text-xs text-sub">PDF, 1쪽</p>
      <div className="relative min-h-[560px] rounded-sm border border-line bg-paper px-14 py-14 text-paper-text">
        {doc.unreadable ? (
          <>
            <HandwritingLines />
            <p
              role="note"
              className="absolute top-1/2 left-1/2 w-[min(320px,80%)] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-line bg-raise p-4 text-center text-[13px] leading-relaxed text-text"
            >
              글자를 읽을 수 없는 문서입니다.
              <br />
              제목과 직접 붙인 태그로만 찾을 수 있습니다.
            </p>
          </>
        ) : (
          <MarkdownBody source={doc.body} />
        )}
      </div>
    </article>
  )
}
