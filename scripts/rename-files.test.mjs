import { execFile } from 'node:child_process'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { planOf, problemOf, tidy } from './rename-files.mjs'

const run = promisify(execFile)

describe('이름 다듬기', () => {
  it.each([
    ['03 강의 노트 (1)_260326_125650.pdf', '03 강의 노트 (1).pdf'],
    ['언어학 (2) (학생용)_251019_213059 (1).pdf', '언어학 (2) (학생용).pdf'],
    ['Ch2_Trees_part1.PDF', 'Ch2 Trees part1.pdf'],
    ['graph+theory  notes.md', 'graph theory notes.md'],
    ['a-short-guide-to-graphs-2e-4nbsped-1234567890-9781234567897_compress.pdf', 'a short guide to graphs 2e.pdf'],
    ['Tom’s Guide.pdf', "Tom's Guide.pdf"],
    ['한글.md'.normalize('NFD'), '한글.md'],
  ])('%s', (from, to) => expect(tidy(from).name).toBe(to))

  it.each(['A Top-Down Approach, 8th Edition.pdf', '보고서 (1).pdf', '2026-12-31 회의.md', 'Data compression.pdf'])(
    '%s은 그대로 둔다',
    (name) => expect(tidy(name).name).toBe(name),
  )

  it('두 번 다듬어도 같다', () => {
    const once = tidy('a_b+c_260326_125650 (1).pdf').name
    expect(tidy(once).name).toBe(once)
  })

  it('뒤가 잘렸을 수 있는 긴 이름을 알린다', () => {
    expect(tidy(`${'긴 이름 '.repeat(12).trim()}_260326_125650.pdf`).note).not.toBe('')
    expect(tidy('짧은 이름_260326_125650.pdf').note).toBe('')
  })
})

it('쓸 수 없는 이름을 막는다', () => {
  for (const name of ['../a.pdf', 'a:b.pdf', 'con.pdf', '.pdf', 'a.exe', `${'a'.repeat(200)}.pdf`]) expect(problemOf(name)).not.toBe('')
  expect(problemOf('정상 이름.pdf')).toBe('')
})

it('같은 이름이 되는 파일은 모두 건너뛴다', () => {
  const pairs = [
    { from: 'a_b.pdf', to: 'a b.pdf' },
    { from: 'a+b.pdf', to: 'A b.pdf' },
    { from: 'c_d.pdf', to: 'c d.pdf' },
  ]
  const plan = planOf(pairs, ['a_b.pdf', 'a+b.pdf', 'c_d.pdf', 'C D.pdf'])
  expect(plan.ready).toEqual([])
  expect(plan.skipped).toHaveLength(3)
})

describe('폴더에서 실행', () => {
  let folder
  const tool = (...args) => run(process.execPath, ['scripts/rename-files.mjs', folder, ...args])
  const names = async () => (await readdir(folder)).filter((name) => !name.startsWith('.')).sort()
  const before = ['x+y.txt', '가_나.pdf', '다_라.md', '다 라.md'].sort()

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'rename-'))
    for (const name of before) await writeFile(join(folder, name), name)
  })
  afterEach(() => rm(folder, { recursive: true, force: true }))

  it('미리 보기는 아무것도 바꾸지 않는다', async () => {
    await tool()
    expect(await readdir(folder).then((all) => all.sort())).toEqual(before)
  })

  it('바꾸고 되돌리며, 내용과 다른 파일은 그대로다', async () => {
    await tool('--apply')
    expect(await names()).toEqual(['x+y.txt', '가 나.pdf', '다_라.md', '다 라.md'].sort())
    expect(await readFile(join(folder, '가 나.pdf'), 'utf8')).toBe('가_나.pdf')
    await tool('--undo')
    expect(await readdir(folder).then((all) => all.sort())).toEqual(before)
  })

  it('직접 고친 이름표대로 바꾼다', async () => {
    const table = join(folder, 'names.tsv')
    await tool('--save', table)
    await writeFile(table, (await readFile(table, 'utf8')).replace('가 나.pdf', '새 이름.pdf'))
    await tool('--from', table, '--apply')
    expect(await names()).toContain('새 이름.pdf')
  })
})
