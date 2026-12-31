/*
 * 폴더에 있는 PDF와 MD 파일의 이름을 한 가지 모양으로 맞춘다. 앱에 넣기 전에 쓴다.
 *
 * 미리 보기: node scripts/rename-files.mjs "D:\문서"            (아무것도 바꾸지 않음)
 * 바꾸기:    node scripts/rename-files.mjs "D:\문서" --apply
 * 되돌리기:  node scripts/rename-files.mjs "D:\문서" --undo     (마지막으로 바꾼 것부터)
 *
 * 이름을 직접 고치려면 --save 이름표.tsv로 저장해 오른쪽 칸을 고친 뒤 --from 이름표.tsv --apply로 쓴다.
 * 하위 폴더는 건드리지 않는다. 파일 내용은 읽지도 바꾸지도 않는다.
 */
import { lstat, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const LOG = /^\.rename-log-\d+\.json$/
const TYPES = /\.(pdf|md)$/i
/** 필기 앱이 붙이는 날짜와 시각(_260326_125650). 뒤의 (1)은 다시 받을 때 붙은 사본 표시다. */
const STAMP = /_\d{6}_\d{6}(?:\s*\(\d+\))?$/
const MAX_LENGTH = 200

/** 새 이름과, 사람이 봐야 하는 까닭을 돌려준다. */
export function tidy(fileName) {
  const ext = fileName.match(TYPES)?.[0] ?? ''
  const stem = fileName.slice(0, fileName.length - ext.length).normalize('NFC')
  let name = stem.replace(STAMP, '')
  // 필기 앱은 긴 이름을 50자쯤에서 자른다. 잘린 글자는 되살릴 수 없다.
  const cut = name !== stem && name.length >= 45
  name = name
    .replace(/[‘’]/g, "'")
    .replace(/[_+\s\p{Cf}\p{Cc}]+/gu, ' ')
    .trim()
  // 띄어쓰기 대신 -로 이은 이름만 푼다. top-down 같은 말은 그대로 둔다.
  const [first] = name.split(' ')
  if (first.split('-').length >= 4) name = name.replace(first, first.replaceAll('-', ' '))
  name = name
    .replace(/(?<![\p{L}\p{N}])(?:97[89]\d{10}|\d{9}[\dXx]|\d*nbsped|compress(?:ed)?$)(?![\p{L}\p{N}])/gu, ' ')
    .replace(/\(\s*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,-]+|[\s.,-]+$/g, '')
  if (!name) name = stem.trim()
  return { name: name + ext.toLowerCase(), note: cut ? '뒤가 잘린 이름일 수 있음' : '' }
}

/** 윈도우에서 쓸 수 없는 이름이면 까닭을 돌려준다. */
export function problemOf(name) {
  if (/[<>:"/\\|?*\p{Cc}]/u.test(name)) return '파일 이름에 쓸 수 없는 글자가 있음'
  if (!TYPES.test(name) || !name.replace(TYPES, '').trim()) return '이름이 비었거나 .pdf, .md로 끝나지 않음'
  if (/^(con|prn|aux|nul|com\d|lpt\d)\./i.test(name)) return '윈도우가 쓰는 이름임'
  if (name.length > MAX_LENGTH) return `이름이 ${MAX_LENGTH}자를 넘음`
  return ''
}

const key = (name) => name.normalize('NFC').toLowerCase()

/** 바꿀 것과 건너뛸 것을 나눈다. 같은 이름이 둘이 되면 둘 다 그대로 둔다. */
export function planOf(pairs, everyName) {
  const changes = pairs.filter(({ from, to }) => from !== to)
  const changing = new Set(changes.map(({ from }) => from))
  const used = new Map()
  for (const { to } of changes) used.set(key(to), (used.get(key(to)) ?? 0) + 1)
  const taken = new Set(everyName.filter((name) => !changing.has(name)).map(key))
  const others = new Map(changes.map(({ from }) => [key(from), from]))
  const ready = []
  const skipped = []
  for (const change of changes) {
    const to = key(change.to)
    const holder = others.get(to)
    const clash = used.get(to) > 1 || taken.has(to) || (holder !== undefined && holder !== change.from)
    const why = problemOf(change.to) || (clash ? '같은 이름의 파일이 있음' : '')
    if (why) skipped.push({ ...change, why })
    else ready.push(change)
  }
  return { ready, skipped }
}

const exists = (path) => lstat(path).then(() => true, () => false)

/** 덮어쓰지 않고 이름을 바꾼다. 대소문자만 다르면 같은 파일이므로 그대로 진행한다. */
async function move(folder, from, to) {
  if (key(from) !== key(to) && (await exists(join(folder, to)))) throw new Error('같은 이름의 파일이 있음')
  await rename(join(folder, from), join(folder, to))
}

async function undo(folder) {
  const last = (await readdir(folder)).filter((name) => LOG.test(name)).sort().at(-1)
  if (!last) return console.log('되돌릴 기록이 없습니다.')
  const left = []
  for (const change of JSON.parse(await readFile(join(folder, last), 'utf8')).reverse()) {
    if (!(await exists(join(folder, change.to)))) {
      // 바꾸기 전에 멈춘 파일은 이미 원래 이름이다.
      if (await exists(join(folder, change.from))) continue
      left.push(change)
      console.log(`못 되돌림: ${change.to} (파일이 없음)`)
      continue
    }
    try {
      await move(folder, change.to, change.from)
      console.log(`되돌림: ${change.from}`)
    } catch (error) {
      left.push(change)
      console.log(`못 되돌림: ${change.to} (${error.message})`)
    }
  }
  if (left.length) {
    await writeFile(join(folder, last), JSON.stringify(left.reverse(), null, 2))
    process.exitCode = 1
  } else await rm(join(folder, last))
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      apply: { type: 'boolean' },
      undo: { type: 'boolean' },
      save: { type: 'string' },
      from: { type: 'string' },
    },
  })
  if (positionals.length !== 1) throw new Error('폴더 하나를 적어 주세요. 예: node scripts/rename-files.mjs "D:\\문서"')
  if (values.undo && (values.apply || values.save || values.from)) throw new Error('--undo는 혼자 써야 합니다')
  const folder = resolve(positionals[0])
  if (values.undo) return undo(folder)

  const entries = await readdir(folder, { withFileTypes: true })
  const everyName = entries.map((entry) => entry.name)
  const files = entries.filter((entry) => entry.isFile() && TYPES.test(entry.name)).map((entry) => entry.name)
  let pairs = files.map((from) => {
    const { name, note } = tidy(from)
    return { from, to: name, note }
  })
  if (values.from) {
    const rows = (await readFile(values.from, 'utf8')).replace(/^\uFEFF/, '').split(/\r?\n/).filter((row) => row.trim())
    pairs = rows.map((row) => {
      const [from, to] = row.split('\t')
      if (!to?.trim()) throw new Error(`이름표를 읽을 수 없습니다: ${row}`)
      if (!files.includes(from)) throw new Error(`폴더에 없는 파일입니다: ${from}`)
      return { from, to: to.trim(), note: '' }
    })
    if (new Set(pairs.map(({ from }) => from)).size !== pairs.length) throw new Error('이름표에 같은 파일이 두 번 있습니다')
  }
  if (values.save) {
    // 엑셀에서도 한글이 깨지지 않도록 BOM을 붙인다. 있던 파일은 덮어쓰지 않는다.
    await writeFile(values.save, '\uFEFF' + pairs.map(({ from, to }) => `${from}\t${to}\r\n`).join(''), { flag: 'wx' })
    console.log(`이름표를 저장했습니다: ${resolve(values.save)}\n`)
  }

  const { ready, skipped } = planOf(pairs, everyName)
  for (const { from, to, note } of ready) console.log(`${from}\n  → ${to}${note ? `   [확인: ${note}]` : ''}`)
  for (const { from, to, why } of skipped) console.log(`${from}\n  건너뜀: ${to} (${why})`)
  console.log(`\n바꿀 파일 ${ready.length}개, 건너뛸 파일 ${skipped.length}개, 그대로 둘 파일 ${pairs.length - ready.length - skipped.length}개`)
  if (!values.apply) return console.log('미리 보기입니다. 실제로 바꾸려면 --apply를 붙이세요.')
  if (!ready.length) return

  // 중간에 멈춰도 되돌릴 수 있도록 기록을 먼저 남긴다.
  await writeFile(join(folder, `.rename-log-${Date.now()}.json`), JSON.stringify(ready.map(({ from, to }) => ({ from, to })), null, 2), { flag: 'wx' })
  let done = 0
  for (const { from, to } of ready) {
    try {
      await move(folder, from, to)
      done++
    } catch (error) {
      console.log(`못 바꿈: ${from} (${error.message})`)
      process.exitCode = 1
    }
  }
  console.log(`${done}개를 바꿨습니다. 되돌리려면 --undo를 쓰세요.`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
