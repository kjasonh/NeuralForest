/** 창이 860px보다 좁으면 앱 대신 보여 줍니다. (PRD 8장) */
export function NarrowNotice() {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-bg p-6 min-[860px]:hidden">
      <div className="max-w-[280px] rounded-xl border border-line bg-raise p-6">
        <p className="text-base font-bold">NeuralForest</p>
        <p className="mt-2 text-[13px] leading-relaxed text-sub">
          PC 브라우저에 맞춰 만들었습니다. PC에서 열어 주세요
        </p>
      </div>
    </div>
  )
}
