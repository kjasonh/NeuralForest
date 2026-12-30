import { useState, type FormEvent } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { Button } from '@/components/ui/button'
import { parseTagInput } from '@/lib/documents/rules'
import type { TopicRequest } from '@/lib/documents/use-documents'
import { cn } from '@/lib/utils'

const MAX_TOPICS = 5

interface Props {
  request: TopicRequest
  /** 건너뛰면 빈 목록입니다. */
  onChoose: (topics: string[]) => void
}

/** 간이 태그가 하나도 붙지 않은 문서가 처음 생겼을 때 한 번만 뜹니다. (화면 10번) */
export function TopicDialog({ request, onChoose }: Props) {
  const [words, setWords] = useState(request.words)
  const [chosen, setChosen] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const full = chosen.length >= MAX_TOPICS

  const toggle = (word: string) =>
    setChosen((list) => (list.includes(word) ? list.filter((w) => w !== word) : full ? list : [...list, word]))

  const addWords = (event: FormEvent) => {
    event.preventDefault()
    const added = parseTagInput(draft)
    setWords((list) => [...new Set([...list, ...added])])
    setChosen((list) => [...new Set([...list, ...added])].slice(0, MAX_TOPICS))
    setDraft('')
  }

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onChoose([])}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-bg/70" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100vh-32px)] w-[calc(100vw-32px)] max-w-[560px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-line bg-raise p-6 text-text">
          <Dialog.Title className="text-xl leading-tight font-bold">어떤 주제의 문서인지 골라 주세요</Dialog.Title>
          <Dialog.Description className="mt-2 text-[13px] leading-relaxed text-sub">
            문서 {request.untagged}개에 맞는 태그를 찾지 못했습니다. 고른 주제는 이 문서들과 앞으로 넣을 문서에
            자동으로 붙습니다.
          </Dialog.Description>

          <div className="mt-6 flex items-center justify-between text-xs text-sub">
            <span id="topic-words">문서에 자주 나온 단어</span>
            <span aria-live="polite" aria-label={`${MAX_TOPICS}개 중 ${chosen.length}개 고름`}>
              {chosen.length} / {MAX_TOPICS}
            </span>
          </div>
          <div role="group" aria-labelledby="topic-words" className="mt-2 flex flex-wrap gap-2">
            {words.map((word) => {
              const selected = chosen.includes(word)
              return (
                <button
                  key={word}
                  type="button"
                  aria-pressed={selected}
                  disabled={full && !selected}
                  onClick={() => toggle(word)}
                  className={cn(
                    'h-8 rounded-full border px-3.5 text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                    selected ? 'border-rose bg-rose text-rose-ink' : 'border-line text-text hover:bg-hover',
                  )}
                >
                  {word}
                </button>
              )
            })}
            {words.length === 0 && <p className="text-[13px] text-sub">자주 나온 단어가 없습니다. 새로 적어 주세요.</p>}
          </div>

          <form onSubmit={addWords} className="mt-4 flex gap-2">
            <label className="min-w-0 flex-1">
              <span className="sr-only">목록에 없으면 새로 적기</span>
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                maxLength={60}
                disabled={full}
                placeholder="목록에 없으면 새로 적기"
                className="h-9 w-full rounded-md border border-line bg-bg px-3 text-[13px] text-text placeholder:text-faint focus-visible:border-rose focus-visible:outline-none"
              />
            </label>
            <Button
              type="submit"
              variant="outline"
              disabled={full || draft.trim() === ''}
              className="h-9 rounded-md border-line bg-transparent px-4 text-xs text-text hover:bg-hover"
            >
              추가
            </Button>
          </form>

          <div className="mt-5 flex justify-end gap-2 border-t border-line pt-4">
            <Button
              variant="outline"
              onClick={() => onChoose([])}
              className="h-10 rounded-md border-line bg-transparent px-4 text-[13px] text-text hover:bg-hover"
            >
              건너뛰기
            </Button>
            <Button
              disabled={chosen.length === 0}
              onClick={() => onChoose(chosen)}
              className="h-10 rounded-md bg-rose px-4 text-[13px] font-semibold text-rose-ink hover:bg-pink"
            >
              이 주제로 태그 붙이기
            </Button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
