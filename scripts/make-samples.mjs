/*
 * 샘플 문서 13개를 만든다. (PRD 10-6)
 * - MD 8개는 public/samples/의 파일이 원본이다.
 * - PDF 5개는 scripts/samples/의 글을 크롬으로 인쇄해 만든다. 13번은 글자가 없는 그림으로 만든다.
 * - 제목, 태그, 고유값, PDF 글자를 src/lib/documents/sample-data.json에 적는다.
 *
 * 실행: node scripts/make-samples.mjs            (정보만 다시 만듦)
 *       node scripts/make-samples.mjs --pdf      (PDF도 다시 만듦. 크롬과 인터넷 연결 필요)
 * 크롬 위치가 다르면 CHROME_PATH로 알려 준다.
 */
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const root = fileURLToPath(new URL('..', import.meta.url))
const outDir = join(root, 'public/samples')
const sourceDir = join(root, 'scripts/samples')
const chrome = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'

const SAMPLES = [
  ['지도학습과 비지도학습 정리', 'md', ['기계학습', '통계']],
  ['신경망 기초 강의 노트', 'pdf', ['기계학습']],
  ['문장을 숫자로 바꾸는 방법', 'md', ['자연어처리', '기계학습']],
  ['한국어 형태소 분석 메모', 'md', ['자연어처리']],
  ['회귀분석 한 장 요약', 'pdf', ['통계']],
  ['표본 크기 정하는 법', 'md', ['통계', '실험설계']],
  ['설문 문항을 만들 때 주의할 점', 'md', ['실험설계']],
  ['선행연구 찾는 순서', 'md', ['문헌조사', '논문작성']],
  ['서론 쓰는 법', 'pdf', ['논문작성']],
  ['논문 읽기 기록 양식', 'md', ['문헌조사', '학습법']],
  ['간격을 두고 복습하는 이유', 'pdf', ['학습법', '인지심리']],
  ['기억 실험 결과 정리', 'md', ['인지심리', '실험설계', '통계']],
  ['손글씨 강의 필기 (스캔)', 'pdf', []],
]
const SCANNED = '손글씨 강의 필기 (스캔)'

const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** 샘플 글에 쓰는 제목, 목록, 문단만 바꾼다. */
function toHtml(source) {
  return source
    .trim()
    .split(/\n{2,}/)
    .flatMap((block) => {
      const lines = block.split('\n')
      const parts = []
      if (lines[0].startsWith('## ')) parts.push(`<h2>${escapeHtml(lines.shift().slice(3))}</h2>`)
      if (lines.length === 0) return parts
      if (lines.every((l) => l.startsWith('- '))) {
        parts.push(`<ul>${lines.map((l) => `<li>${escapeHtml(l.slice(2))}</li>`).join('')}</ul>`)
      } else {
        parts.push(`<p>${escapeHtml(lines.join(' '))}</p>`)
      }
      return parts
    })
    .join('\n')
}

const page = (title, font, style, body) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${font}&display=block">
<style>*{box-sizing:border-box}body{margin:0}${style}</style></head><body>${body}</body></html>`

async function chromeRun(work, name, args, url) {
  await run(chrome, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    `--user-data-dir=${join(work, `profile-${name}`)}`,
    '--virtual-time-budget=5000',
    '--user-agent=NeuralForest',
    ...args,
    url,
  ], { timeout: 60_000 })
}

async function makePdf(work, index, title) {
  const source = await readFile(join(sourceDir, `${title}.md`), 'utf8')
  const htmlPath = join(work, `${index}.html`)
  const url = pathToFileURL(htmlPath).href

  if (title === SCANNED) {
    // 글을 먼저 그림으로 찍고, 그 그림만 PDF에 넣어 글자가 뽑히지 않게 한다.
    await writeFile(
      htmlPath,
      page(
        title,
        'Nanum+Pen+Script',
        `body{width:1000px;height:1414px;padding:110px 90px;background:#f6f2e8;color:#33364a;
         font:46px/1.32 'Nanum Pen Script';white-space:pre-wrap;transform:rotate(-.6deg)}
         html{background:#f6f2e8}`,
        escapeHtml(source),
      ),
    )
    const png = join(work, `${index}.png`)
    await chromeRun(work, `${index}-shot`, [`--screenshot=${png}`, '--window-size=1000,1414', '--hide-scrollbars'], url)
    const data = (await readFile(png)).toString('base64')
    await writeFile(
      htmlPath,
      `<!doctype html><html lang="ko"><meta charset="utf-8"><title>${escapeHtml(title)}</title>
       <style>@page{size:A4;margin:0}body{margin:0}img{display:block;width:210mm;height:296mm}</style>
       <img alt="" src="data:image/png;base64,${data}"></html>`,
    )
  } else {
    await writeFile(
      htmlPath,
      page(
        title,
        'IBM+Plex+Sans+KR:wght@400;600;700',
        `@page{size:A4;margin:24mm 22mm}body{font:12pt/1.8 'IBM Plex Sans KR';color:#262327;word-break:keep-all}
         h1{font-size:22pt;line-height:1.3;margin:0 0 9mm}h2{font-size:14pt;margin:8mm 0 2mm}p{margin:0 0 4mm}li{margin:0 0 1.5mm}`,
        `<h1>${escapeHtml(title)}</h1>${toHtml(source)}`,
      ),
    )
  }
  await chromeRun(
    work,
    `${index}-pdf`,
    [`--print-to-pdf=${join(outDir, `${title}.pdf`)}`, '--no-pdf-header-footer'],
    url,
  )
}

if (process.argv.includes('--pdf')) {
  const work = await mkdtemp(join(tmpdir(), 'nf-samples-'))
  try {
    await Promise.all(
      SAMPLES.map(([title, type], i) => (type === 'pdf' ? makePdf(work, i + 1, title) : null)),
    )
  } finally {
    await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}

const data = await Promise.all(
  SAMPLES.map(async ([title, type, tags], i) => {
    const fileName = `${title}.${type}`
    const bytes = await readFile(join(outDir, fileName))
    let pages = null
    if (type === 'pdf') {
      const source = await readFile(join(sourceDir, `${title}.md`), 'utf8')
      const text = source.replace(/^(## |- )/gm, '').replace(/\n+/g, '\n').trim()
      pages = [title === SCANNED ? '' : `${title}\n${text}`]
    }
    return {
      id: `doc-${i + 1}`,
      title,
      type,
      fileName,
      hash: createHash('sha256').update(bytes).digest('hex'),
      // 최근에 넣은 문서가 위에 오므로, 1번이 맨 위에 오도록 1분씩 앞당긴다.
      addedAt: new Date(Date.UTC(2026, 11, 20, 3, 0) - i * 60_000).toISOString(),
      tags,
      pages,
    }
  }),
)
await writeFile(join(root, 'src/lib/documents/sample-data.json'), `${JSON.stringify(data, null, 2)}\n`)
console.log(`샘플 ${data.length}개의 정보를 적었습니다.`)
