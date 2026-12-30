'use client'

import { useEffect, useState } from 'react'
import { downloadOriginal, DriveError, trashOriginal, uploadOriginal } from '@/lib/drive/client'
import { sha256 } from '@/lib/import/read'

/*
 * 6A에서 로그인, DB, 드라이브를 확인하는 임시 페이지입니다. 6B를 배포할 때 지웁니다.
 */
export default function CheckPage() {
  const [email, setEmail] = useState<string | null>()
  const [lines, setLines] = useState<string[]>([])
  const [running, setRunning] = useState(false)
  const [pdf, setPdf] = useState<string | null>(null)

  useEffect(() => {
    void fetch('/api/me')
      .then(async (r) => setEmail(r.ok ? ((await r.json()) as { email: string }).email : null))
      .catch(() => setEmail(null))
  }, [])

  const run = async () => {
    setRunning(true)
    setLines([])
    const say = (text: string) => setLines((all) => [...all, text])
    const timed = async <T,>(name: string, work: () => Promise<T>) => {
      const from = performance.now()
      const result = await work()
      say(`성공: ${name} (${((performance.now() - from) / 1000).toFixed(1)}초)`)
      return result
    }
    try {
      await timed('로그인과 DB 확인', async () => {
        if (!(await fetch('/api/me')).ok) throw new Error('로그인을 확인하지 못했습니다')
      })
      // 압축되지 않는 20MB 파일을 만들어 씁니다.
      const bytes = new Uint8Array(20 * 1024 * 1024)
      for (let i = 0; i < bytes.length; i += 65_536) crypto.getRandomValues(bytes.subarray(i, i + 65_536))
      const id = await timed('20MB 올리기', () =>
        uploadOriginal('NeuralForest 점검용.bin', 'application/octet-stream', new Blob([bytes])),
      )
      const back = await timed('20MB 다시 받기', async () => (await downloadOriginal(id)).arrayBuffer())
      if ((await sha256(back)) !== (await sha256(bytes.buffer))) throw new Error('받은 파일이 올린 것과 다릅니다')
      say('성공: 올린 파일과 받은 파일이 같음')
      await timed('점검용 파일을 휴지통으로 옮기기', () => trashOriginal(id))

      const sample = await (await fetch('/samples/회귀분석 한 장 요약.pdf')).blob()
      const pdfId = await timed('PDF 올리기', () => uploadOriginal('NeuralForest 점검용.pdf', 'application/pdf', sample))
      const opened = await timed('PDF 열기', () => downloadOriginal(pdfId))
      setPdf(URL.createObjectURL(opened.slice(0, opened.size, 'application/pdf')))
      await timed('점검용 PDF를 휴지통으로 옮기기', () => trashOriginal(pdfId))
      say('모두 성공했습니다. 아래에 PDF가 보이면 끝입니다.')
    } catch (error) {
      const reason = error instanceof DriveError ? `드라이브 ${error.reason}` : error instanceof Error ? error.message : ''
      say(`실패: ${reason}`)
    } finally {
      setRunning(false)
    }
  }

  return (
    <main className="mx-auto flex max-w-2xl flex-col items-start gap-4 bg-bg p-10 text-text">
      <h1 className="text-xl font-bold">연결 점검</h1>
      {email === undefined && <p>확인하는 중</p>}
      {email === null && (
        <a href="/api/auth/login" className="rounded-md bg-rose px-5 py-3 font-bold text-rose-ink">
          구글로 로그인
        </a>
      )}
      {email && (
        <>
          <p>{email}로 로그인했습니다.</p>
          <button
            type="button"
            onClick={run}
            disabled={running}
            className="rounded-md bg-rose px-5 py-3 font-bold text-rose-ink disabled:opacity-50"
          >
            {running ? '점검하는 중' : '점검 시작'}
          </button>
        </>
      )}
      <ol role="status" className="flex flex-col gap-1 text-sm">
        {lines.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ol>
      {pdf && <iframe src={pdf} title="드라이브에서 연 PDF" className="h-[480px] w-full border border-line" />}
    </main>
  )
}
