import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mayJoin } from './allowed'
import type { Query } from './db'
import { createLibrary, LIMITS, signIn, userEmail, type Library } from './library'

// PC 안에서 도는 진짜 PostgreSQL입니다. 네온에는 연결하지 않습니다.
let query: Query
let mine: Library
let theirs: Library
let myId: string

beforeAll(async () => {
  const db = new PGlite()
  const schema = await readFile('db/schema.sql', 'utf8')
  await db.exec(schema)
  await db.exec(schema)
  query = async <Row>(text: string, params: unknown[] = []) => (await db.query<Row>(text, params)).rows
}, 30_000)

beforeEach(async () => {
  await query('delete from users')
  myId = (await signIn(query, 'google-1', 'me@example.com', true))!
  mine = createLibrary(query, myId)
  theirs = createLibrary(query, (await signIn(query, 'google-2', 'other@example.com', true))!)
})

describe('가입 (ST-10)', () => {
  it('허용하지 않은 사람은 기록을 남기지 않고, 이미 가입한 사람은 목록에 없어도 들어온다', async () => {
    expect(await signIn(query, 'google-3', 'stranger@example.com', false)).toBeNull()
    expect(await query('select 1 from users where google_id = $1', ['google-3'])).toEqual([])
    expect(await signIn(query, 'google-1', 'me@example.com', false)).toBe(myId)
  })

  it('목록은 대소문자와 빈칸을 가리지 않고, 비었거나 확인되지 않은 이메일이면 막는다', () => {
    const check = (list: string | undefined, email = 'Me@Example.com', verified = true) => {
      vi.stubEnv('ALLOWED_EMAILS', list)
      return mayJoin(email, verified)
    }
    expect([check('a@b.c, me@example.com '), check('*')]).toEqual([true, true])
    expect([check(undefined), check(''), check(','), check('example.com'), check('*@example.com')]).toEqual(Array(5).fill(false))
    expect([check('me@example.com', '', true), check('', ''), check('me@example.com', undefined, false), check('*', undefined, false)]).toEqual(Array(4).fill(false))
    vi.unstubAllEnvs()
  })
})

const input = (n: number, pageCount = 1) => ({
  // 두 사람이 같은 문서를 넣는 시험이 있어 번호는 매번 새로 만듭니다.
  id: crypto.randomUUID(),
  mode: 'ai' as const,
  title: `문서 ${n}`,
  type: 'pdf' as const,
  hash: n.toString(16).padStart(64, '0'),
  pageCount,
  addedAt: new Date(Date.UTC(2026, 11, 30, 0, n)).toISOString(),
})

async function add(library: Library, n: number, pages = ['본문']) {
  const result = await library.create(input(n, pages.length))
  if (!('id' in result)) throw new Error(result.state)
  await library.savePages(result.id, pages.map((text, i) => ({ no: i + 1, text })))
  await library.attachOriginal(result.id, `drive-${n}`)
  return result.id
}

describe('저장하고 불러오기 (ST-02)', () => {
  it('최근에 넣은 순서로, 태그는 붙인 순서로 돌려준다', async () => {
    await add(mine, 1)
    const id = await add(mine, 2, ['첫 쪽', '둘째 쪽'])
    await mine.finishAnalysis(id, 'done', [
      { name: '형법', source: 'ai' },
      { name: '가', source: 'ai' },
    ])
    const docs = await mine.list()
    expect(docs.map((d) => d.title)).toEqual(['문서 2', '문서 1'])
    expect(docs[0]).toMatchObject({ title: '문서 2', pageCount: 2, mode: 'ai', saved: true, status: 'done', driveFileId: 'drive-2' })
    expect(docs[0].tags).toEqual([
      { name: '형법', source: 'ai' },
      { name: '가', source: 'ai' },
    ])
    expect(await mine.pages(id)).toEqual(['첫 쪽', '둘째 쪽'])
  })

  it('다시 로그인해도 같은 사람이고, 바뀐 이메일을 따른다', async () => {
    expect(await signIn(query, 'google-1', 'new@example.com', false)).toBe(myId)
    expect(await userEmail(query, myId)).toBe('new@example.com')
  })

  it('이미 저장한 내용은 중복이고, 다른 사람은 넣을 수 있다 (ST-07)', async () => {
    await add(mine, 1)
    expect(await mine.create(input(1))).toEqual({ state: 'duplicate' })
    expect(await theirs.create(input(1))).toMatchObject({ state: 'created' })
  })

  it('원본이나 글자 중 하나만 있으면 저장되지 않은 것이고, 이어서 저장할 수 있다 (ST-08)', async () => {
    const first = await mine.create(input(1, 2))
    const id = 'id' in first ? first.id : ''
    await mine.attachOriginal(id, 'drive-1')
    await mine.savePages(id, [{ no: 1, text: '첫 쪽' }])
    expect((await mine.list())[0].saved).toBe(false)
    expect(await mine.create(input(1, 2))).toEqual({ id, state: 'resumed', driveFileId: 'drive-1' })
    await mine.savePages(id, [{ no: 2, text: '둘째 쪽' }])
    expect((await mine.list())[0].saved).toBe(true)
  })
})

describe('태그', () => {
  it('지운 태그는 앱이 다시 붙이지 못하고, 직접 붙이면 돌아온다 (AI-03)', async () => {
    const id = await add(mine, 1)
    const names = async () => (await mine.list())[0].tags
    await mine.addTags(id, [{ name: '통계', source: 'ai' }])
    await mine.removeTag(id, '통계')
    await mine.addTags(id, [{ name: '통계', source: 'ai' }])
    await mine.addTags(id, [{ name: '통계', source: 'rule' }])
    expect(await names()).toEqual([])
    await mine.addTags(id, [{ name: '통계', source: 'manual' }])
    await mine.addTags(id, [{ name: '통계', source: 'ai' }])
    expect(await names()).toEqual([{ name: '통계', source: 'manual' }])
  })

  it('분석은 한 번만 끝나, 두 창에서 함께 해도 태그가 더 붙지 않는다 (AI-02)', async () => {
    const id = await add(mine, 1)
    const first = await mine.finishAnalysis(id, 'done', [{ name: '통계', source: 'ai' }])
    expect(await mine.finishAnalysis(id, 'done', [{ name: '실험', source: 'ai' }])).toEqual(first)
    expect(first).toEqual([{ name: '통계', source: 'ai' }])
  })

  it('고른 주제와 창을 띄웠는지를 기억한다', async () => {
    await mine.addTopics(['형법', '판례'])
    await mine.addTopics(['형법'])
    await mine.markTopicsAsked()
    expect(await mine.topics()).toEqual({ names: ['형법', '판례'], asked: true })
    expect(await theirs.topics()).toEqual({ names: [], asked: false })
  })
})

describe('주인 확인 (ST-04)', () => {
  it('다른 계정은 내 문서를 읽거나 바꾸거나 지울 수 없다', async () => {
    const id = await add(mine, 1, ['비밀 글'])
    await mine.addTags(id, [{ name: '내태그', source: 'manual' }])
    const before = await mine.list()

    expect(await theirs.list()).toEqual([])
    expect(await theirs.pages(id)).toEqual([])
    expect(await theirs.savePages(id, [{ no: 1, text: '바꿔치기' }])).toBe(false)
    expect((await mine.list())[0].driveLinked).toBe(false)
    expect(await theirs.attachOriginal(id, 'other', true)).toBe(false)
    await theirs.addTags(id, [{ name: '남의태그', source: 'manual' }])
    await theirs.removeTag(id, '내태그')
    await theirs.finishAnalysis(id, 'no_text', [])
    expect(await theirs.deleteDocument(id)).toBeNull()

    expect(await mine.list()).toEqual(before)
    expect(await mine.pages(id)).toEqual(['비밀 글'])
    expect(await query('select 1 from tags where name = $1', ['남의태그'])).toEqual([])
  })

  it('SQL처럼 생긴 이름도 글자로만 저장한다', async () => {
    const id = await add(mine, 1)
    const name = "'; drop table--"
    await mine.addTags(id, [{ name, source: 'manual' }])
    expect((await mine.list())[0].tags[0].name).toBe(name)
  })
})

describe('카드팩', () => {
  const tagged = async (library: Library, n: number, names: string[], text = '본문') => {
    const id = await add(library, n, [text])
    await library.finishAnalysis(id, 'done', names.map((name) => ({ name, source: 'ai' })), `설명 ${n}`)
    return id
  }

  it('한 줄 설명과 대표 팩, 큰 팩을 저장하고 다시 불러온다', async () => {
    const a = await tagged(mine, 1, ['통계', '실험설계'], '통계 통계 통계 통계')
    const b = await tagged(mine, 2, ['통계', '실험설계', '혼자'])
    const { packs, homes } = await mine.organize([a, b])
    expect(packs).toHaveLength(1)
    expect(new Set(packs[0].tags)).toEqual(new Set(['통계', '실험설계']))
    expect(homes[a]).toEqual({ name: '통계', why: 'said' })
    // 카드팩 순서까지 같아야 자동으로 붙는 이름이 새로고침 뒤에도 같습니다.
    expect(packs).toEqual(await mine.packs())
    expect(packs[0]).toMatchObject({ locked: false, name: null })
    const docs = await mine.list()
    expect(docs.find((d) => d.id === a)).toMatchObject({ summary: '설명 1', home: { name: '통계', why: 'said' }, tierPick: null })
    expect(docs.find((d) => d.id === b)!.home).toEqual(homes[b])
  })

  it('색은 처음 한 번만 정하고, 새 큰 팩은 다른 색을 쓴다 (CP-03)', async () => {
    await tagged(mine, 1, ['통계'])
    await tagged(mine, 2, ['통계'])
    const [first] = (await mine.organize([])).packs
    for (let n = 3; n < 9; n++) await tagged(mine, n, [`주제${n >> 1}`])
    const { packs } = await mine.organize([])
    expect(packs.length).toBeGreaterThan(2)
    expect(packs.find((g) => g.id === first.id)!.color).toBe(first.color)
    expect(new Set(packs.map((g) => g.color)).size).toBe(packs.length)
    expect((await mine.organize([])).packs).toEqual(packs)
  })

  it('카드팩의 자리와 나무는 문서를 더 넣어도 그대로이고, 팩에서 빠지면 비운다', async () => {
    const a = await tagged(mine, 1, ['통계', '실험설계'])
    await tagged(mine, 2, ['통계', '실험설계'])
    const [first] = (await mine.organize([])).packs
    expect(first.covers.map((c) => c.slot)).toEqual([0, 1])
    await tagged(mine, 3, ['통계', '새 주제'])
    await tagged(mine, 4, ['통계', '새 주제'])
    await mine.organize([])
    const [next] = await mine.packs()
    expect(next.covers.slice(0, 2)).toEqual(first.covers)
    expect(next.covers[2]).toMatchObject({ tag: '새 주제', slot: 2 })
    await mine.deleteDocument(a)
    await mine.organize([])
    expect(await query('select pack_slot, tree from tags where name = $1', ['실험설계'])).toEqual([{ pack_slot: null, tree: null }])
  })

  it('표지를 정하기 전에 만든 팩은 다시 맞출 때 채운다', async () => {
    await tagged(mine, 1, ['통계'])
    await tagged(mine, 2, ['통계'])
    const { packs } = await mine.organize([])
    await query('update tags set pack_slot = null, tree = null')
    expect((await mine.packs())[0].covers).toEqual([])
    expect((await mine.organize([])).packs).toEqual(packs)
  })

  it('바꾼 이름과 색은 문서를 더 넣어도 남는다', async () => {
    await tagged(mine, 1, ['통계'])
    await tagged(mine, 2, ['통계'])
    const [pack] = (await mine.organize([])).packs
    expect(await mine.updatePack(pack.id, { name: '내 연구' })).toBe(true)
    expect(await mine.updatePack(pack.id, { color: 11 })).toBe(true)
    await tagged(mine, 3, ['통계', '실험설계'])
    await tagged(mine, 4, ['통계', '실험설계'])
    await mine.organize([])
    expect((await mine.packs()).find((g) => g.id === pack.id)).toMatchObject({ name: '내 연구', color: 11, locked: true })
    await mine.updatePack(pack.id, { name: null })
    expect((await mine.packs()).find((g) => g.id === pack.id)).toMatchObject({ name: null, color: 11 })
  })

  it('직접 고른 대표와 등급은 남고, 그 태그를 지우면 다시 정한다 (CP-04, CP-05)', async () => {
    const a = await tagged(mine, 1, ['통계', '실험설계'], '통계 통계 통계 통계')
    await tagged(mine, 2, ['통계', '실험설계'])
    await mine.organize([a])
    expect(await mine.pickHome(a, '없는 태그')).toBe(false)
    expect(await mine.pickHome(a, '실험설계')).toBe(true)
    expect(await mine.pickTier(a, 0)).toBe(true)
    await mine.organize([a])
    const find = async () => (await mine.list()).find((d) => d.id === a)!
    expect(await find()).toMatchObject({ home: { name: '실험설계', why: 'manual' }, tierPick: 0 })
    await mine.removeTag(a, '실험설계')
    await mine.organize([a])
    expect((await find()).home).toEqual({ name: '통계', why: 'one' })
    await mine.pickTier(a, null)
    expect((await find()).tierPick).toBeNull()
  })

  it('팩이 사라지면 큰 팩과 대표 팩도 비운다', async () => {
    const a = await tagged(mine, 1, ['통계'])
    const b = await tagged(mine, 2, ['통계'])
    await mine.organize([a, b])
    await mine.deleteDocument(b)
    expect(await mine.organize([])).toEqual({ packs: [], homes: { [a]: null } })
    expect(await query('select 1 from big_packs')).toEqual([])
    expect((await mine.list())[0].home).toBeNull()
  })

  it('첫 쪽 그림을 저장하고, 목록에는 있는지만 알린다', async () => {
    const id = await add(mine, 1)
    const image = Buffer.from([1, 2, 255, 0])
    expect(await mine.preview(id)).toBeNull()
    expect(await mine.savePreview(id, image, 640, 900)).toBe(true)
    expect(await mine.preview(id)).toEqual(image)
    expect((await mine.list())[0].hasPreview).toBe(true)
  })

  it('MD는 본문의 앞부분만 목록에 담는다', async () => {
    const created = await mine.create({ ...input(1), type: 'md' })
    await mine.savePages('id' in created ? created.id : '', [{ no: 1, text: '가'.repeat(2000) }])
    expect((await mine.list())[0].excerpt).toBe('가'.repeat(500))
  })

  it('다른 계정은 내 팩, 그림, 대표, 등급을 보거나 바꿀 수 없다 (ST-04)', async () => {
    const a = await tagged(mine, 1, ['통계'])
    await tagged(mine, 2, ['통계'])
    const [pack] = (await mine.organize([])).packs
    await mine.savePreview(a, Buffer.from('그림'), 640, 900)
    const before = [await mine.list(), await mine.packs()]

    expect(await theirs.packs()).toEqual([])
    expect(await theirs.organize([a])).toEqual({ packs: [], homes: {} })
    expect(await theirs.updatePack(pack.id, { name: '남의 이름', color: 0 })).toBe(false)
    expect(await theirs.pickHome(a, '통계')).toBe(false)
    expect(await theirs.pickTier(a, 0)).toBe(false)
    expect(await theirs.preview(a)).toBeNull()
    expect(await theirs.savePreview(a, Buffer.from('남'), 1, 1)).toBe(false)

    expect([await mine.list(), await mine.packs()]).toEqual(before)
    expect(await mine.preview(a)).toEqual(Buffer.from('그림'))
  })
})

describe('지우기', () => {
  it('문서를 지우면 글자와 태그도 사라지고 원본 번호를 돌려준다 (ST-05)', async () => {
    const id = await add(mine, 1)
    await mine.addTags(id, [{ name: '통계', source: 'ai' }])
    await mine.addTopics(['남길 주제'])
    expect(await mine.deleteDocument(id)).toEqual({ driveFileId: 'drive-1' })
    expect(await query('select name from tags')).toEqual([{ name: '남길 주제' }])
    for (const table of ['documents', 'document_pages', 'document_tags']) {
      expect(await query(`select 1 from ${table}`)).toEqual([])
    }
  })

  it('지운 문서를 다시 넣으면 새 문서이고, 예전에 지운 태그도 다시 붙을 수 있다', async () => {
    const id = await add(mine, 1)
    await mine.addTags(id, [{ name: '통계', source: 'ai' }])
    await mine.removeTag(id, '통계')
    await mine.deleteDocument(id)
    const again = await add(mine, 1)
    expect((await mine.list())[0].tags).toEqual([])
    await mine.addTags(again, [{ name: '통계', source: 'ai' }])
    expect((await mine.list())[0].tags).toEqual([{ name: '통계', source: 'ai' }])
  })

  it('계정을 지우면 그 사람의 기록만 모두 사라진다 (ST-06)', async () => {
    const id = await add(mine, 1)
    await mine.addTags(id, [{ name: '통계', source: 'ai' }])
    await add(mine, 2).then((other) => mine.addTags(other, [{ name: '통계', source: 'ai' }]))
    await mine.organize([id])
    await mine.savePreview(id, Buffer.from('그림'), 1, 1)
    await add(theirs, 1)
    await mine.deleteAccount()
    expect(await userEmail(query, myId)).toBeNull()
    for (const table of ['documents', 'tags', 'big_packs']) expect(await query(`select 1 from ${table} where user_id = $1`, [myId])).toEqual([])
    expect(await query('select 1 from document_pages')).toHaveLength(1)
    expect(await query('select 1 from document_tags')).toEqual([])
    expect(await query('select 1 from document_previews')).toEqual([])
    expect(await theirs.list()).toHaveLength(1)
  })
})

describe('본문 검색 (FD-08)', () => {
  it('문서마다 처음 나온 쪽과 앞뒤 글을 돌려준다', async () => {
    const id = await add(mine, 1, ['첫 쪽', '앞의 글 과적합을 막는 방법', '과적합 다시'])
    await add(mine, 2, ['다른 글'])
    expect(await mine.search('과적합')).toEqual([{ id, page: 2, before: '앞의 글 ', match: '과적합', after: '을 막는 방법' }])
    expect(await mine.search('없는말')).toEqual([])
    expect(await mine.search('  ')).toEqual([])
  })

  it('대소문자와 줄바꿈을 가리지 않고, 찾은 글자는 원문대로 보여 준다', async () => {
    await add(mine, 1, ['We use Deep\nLearning here'])
    expect((await mine.search('deep  learning'))[0]).toMatchObject({ match: 'Deep Learning', page: 1 })
  })

  it('정규식 기호도 글자로만 찾는다', async () => {
    const id = await add(mine, 1, ["a.b (c) 50% it's [x] \\d+ 끝"])
    for (const text of ['a.b', '(c)', '50%', "it's", '[x]', '\\d+']) expect((await mine.search(text)).map((h) => h.id)).toEqual([id])
    for (const text of ['a.c', '.*', 'axb', '***=a', '(?i)a']) expect(await mine.search(text)).toEqual([])
  })

  it('남의 문서와 지운 문서는 나오지 않는다', async () => {
    const id = await add(mine, 1, ['비밀 글'])
    expect(await theirs.search('비밀')).toEqual([])
    await mine.deleteDocument(id)
    expect(await mine.search('비밀')).toEqual([])
  })
})

describe('계정별 제한 (개발 계획 3-1)', () => {
  it('하루 검색 수를 넘기면 거절하고, 날이 바뀌면 다시 센다', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => mine.takeSearch(5)))
    expect(results.filter(Boolean)).toHaveLength(5)
    expect(await theirs.takeSearch(5)).toBe(true)
    await query("update users set search_day = search_day - 1 where id = $1", [myId])
    expect(await mine.takeSearch(5)).toBe(true)
  })

  it('하루 AI 호출 수를 넘기면 거절하고, 동시에 보내도 넘지 않는다', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => mine.takeAiCall(5)))
    expect(results.filter(Boolean)).toHaveLength(5)
    expect(await theirs.takeAiCall(5)).toBe(true)
    await query(`update users set ai_day = ai_day - 1 where id = $1`, [myId])
    expect(await mine.takeAiCall(5)).toBe(true)
  })

  it('저장량을 넘는 글자는 저장하지 않는다', async () => {
    const result = await mine.create(input(1, 2))
    const id = 'id' in result ? result.id : ''
    const half = 'a'.repeat(LIMITS.textBytes / 2)
    expect(await mine.savePages(id, [{ no: 1, text: half }])).toBe(true)
    expect(await mine.savePages(id, [{ no: 2, text: `${half}a` }])).toBe(false)
    expect((await mine.list())[0].saved).toBe(false)
    // 첫 쪽 그림도 같은 저장량에 넣어 셉니다.
    expect(await mine.savePreview(id, Buffer.from('그림'), 1, 1)).toBe(true)
    expect(await mine.savePages(id, [{ no: 2, text: half }])).toBe(false)
  }, 30_000)

  it('전체 쪽수를 넘는 쪽은 저장하지 않는다', async () => {
    const result = await mine.create(input(1, 1))
    expect(await mine.savePages('id' in result ? result.id : '', [{ no: 2, text: '초과' }])).toBe(false)
  })

  it('문서 수를 넘기면 거절한다', async () => {
    await query(
      `insert into documents (user_id, title, type, hash, page_count, status, mode)
       select $1, 'x', 'md', lpad(to_hex(n + 100000), 64, '0'), 1, 'done', 'rule' from generate_series(1, $2::int) n`,
      [myId, LIMITS.documents],
    )
    expect(await mine.create(input(1))).toEqual({ state: 'full' })
  })
})
