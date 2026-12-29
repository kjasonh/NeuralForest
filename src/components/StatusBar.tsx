import type { AnalysisState } from '@/lib/documents/use-documents'

interface Props {
  docCount: number
  linkCount: number
  analysis: AnalysisState | null
}

export function StatusBar({ docCount, linkCount, analysis }: Props) {
  return (
    <footer className="flex h-7 shrink-0 items-center gap-4 border-t border-line bg-side px-3.5 text-xs text-sub">
      <span>문서 {docCount}개</span>
      <span>연결 {linkCount}개</span>
      {analysis && (
        <span role="status" className="text-accent-text">
          분석 중 ({analysis.done}/{analysis.total})
        </span>
      )}
    </footer>
  )
}
