import type { AnalysisState } from '@/lib/documents/use-documents'

interface Props {
  docCount: number
  linkCount: number
  /** 카드팩 보기에서만 줍니다. */
  packs?: { big: number; card: number }
  analysis: AnalysisState | null
}

export function StatusBar({ docCount, linkCount, packs, analysis }: Props) {
  return (
    <footer className="flex h-7 shrink-0 items-center gap-4 border-t border-line bg-side px-3.5 text-xs text-sub">
      <span>문서 {docCount}개</span>
      <span>연결 {linkCount}개</span>
      {packs && (
        <>
          <span>큰 팩 {packs.big}개</span>
          <span>카드팩 {packs.card}개</span>
        </>
      )}
      {analysis && (
        <span role="status" className="text-accent-text">
          분석 중 ({analysis.done}/{analysis.total})
        </span>
      )}
    </footer>
  )
}
