import { useSyncExternalStore } from 'react'
import { MarkdownBody } from '@/components/MarkdownBody'
import type { Doc } from '@/lib/documents/types'

const noSubscription = () => () => {}

/** 브라우저에 들어 있는 PDF 보기 기능으로 원본을 그대로 보여 줍니다. */
function PdfView({ doc }: { doc: Doc }) {
  const canShow = useSyncExternalStore(
    noSubscription,
    () => navigator.pdfViewerEnabled !== false,
    () => true,
  )

  if (!canShow) {
    return (
      <p className="text-[13px] leading-relaxed text-sub">
        이 브라우저에서는 PDF를 바로 볼 수 없습니다.{' '}
        <a href={doc.file} target="_blank" rel="noreferrer" className="text-accent-text underline">
          새 탭에서 열기
        </a>
      </p>
    )
  }
  return (
    <iframe
      key={doc.id}
      src={doc.file}
      title={`${doc.title} PDF`}
      className="min-h-0 w-full flex-1 rounded-sm border border-line bg-paper"
    />
  )
}

export function Reader({ doc }: { doc: Doc }) {
  if (doc.type === 'md') {
    return (
      <div key={doc.id} className="thin-scroll h-full overflow-y-auto">
        <article className="mx-auto max-w-[720px] px-10 py-12">
          <h2 className="mb-6 text-[30px] leading-tight font-bold text-pretty">{doc.title}</h2>
          <MarkdownBody source={doc.pages[0] ?? ''} />
        </article>
      </div>
    )
  }

  return (
    <article className="flex h-full flex-col gap-4 px-6 py-6">
      <h2 className="text-2xl leading-tight font-bold text-pretty">{doc.title}</h2>
      {doc.status === 'no_text' && (
        <p
          role="note"
          className="rounded-md border border-mauve bg-raise px-4 py-3 text-[13px] leading-relaxed text-text"
        >
          글자를 읽을 수 없는 문서입니다. 제목과 직접 붙인 태그로만 찾을 수 있습니다
        </p>
      )}
      <PdfView doc={doc} />
    </article>
  )
}
