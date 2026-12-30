/*
 * PDF.js의 작업용 코드와 한글 글자표(cMap)를 public/pdfjs/로 옮긴다. (PRD 9-2)
 * 설치된 버전과 늘 같도록 dev와 build 앞에서 실행하며, Git에는 넣지 않는다.
 */
import { cp, mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const from = new URL('../node_modules/pdfjs-dist/', import.meta.url)
const to = new URL('../public/pdfjs/', import.meta.url)

await rm(to, { recursive: true, force: true })
await mkdir(to, { recursive: true })
for (const [source, target] of [
  ['build/pdf.worker.min.mjs', 'pdf.worker.min.mjs'],
  ['cmaps', 'cmaps'],
  ['LICENSE', 'LICENSE'],
]) {
  await cp(fileURLToPath(new URL(source, from)), fileURLToPath(new URL(target, to)), {
    recursive: true,
    dereference: true,
  })
}
