import 'server-only'
import type { BodyHit, DocStatus, DocType, ImportMode, Tag } from '@/lib/documents/types'
import { organize, type OrganizeDoc } from '@/lib/packs/organize'
import { HOME_TEXT } from '@/lib/packs/rules'
import type { BigPack, Home, Tier } from '@/lib/packs/types'
import { plainText, snippetOf } from '@/lib/documents/rules'
import type { Query } from './db'

/*
 * 한 사람의 보관함을 읽고 쓰는 유일한 곳입니다.
 * 모든 함수가 userId를 받아 SQL 안에서 주인을 확인합니다. (ST-04)
 * 남의 문서 번호를 넣으면 없는 문서와 똑같이 처리합니다.
 */

export const LIMITS = {
  documents: 1_000,
  pagesPerDocument: 3_000,
  /** 계정 하나가 저장할 수 있는 글자와 첫 쪽 그림의 크기 */
  textBytes: 60 * 1024 * 1024,
  /** 첫 쪽 그림 하나의 크기. 브라우저는 150KB까지로 줄여 보냅니다. */
  previewBytes: 160 * 1024,
  aiCallsPerDay: 100,
  /** 본문 검색은 저장한 글자를 모두 읽으므로 세어 둡니다. */
  searchesPerDay: 2_000,
}

export interface StoredDoc {
  id: string
  title: string
  type: DocType
  hash: string
  driveFileId: string | null
  driveLinked: boolean
  pageCount: number
  status: DocStatus
  mode: ImportMode
  addedAt: string
  /** 원본과 글자가 모두 저장됐는지 (ST-08) */
  saved: boolean
  tags: Tag[]
  excerpt: string
  summary: string
  home: Home | null
  tierPick: Tier | null
  hasPreview: boolean
}

/** 카드에 보여 줄 MD 본문의 길이 */
const EXCERPT = 500

/** resumed면 저장되다 만 문서를 이어서 씁니다. 원본이 이미 드라이브에 있으면 다시 올리지 않습니다. */
export type CreateResult =
  | { state: 'created' | 'resumed'; id: string; driveFileId: string | null }
  | { state: 'duplicate' | 'full' }

/** 원본 번호가 있고, 저장된 쪽수가 전체 쪽수와 같아야 저장된 것입니다. */
const SAVED = `(d.drive_file_id is not null
  and (select count(*) from document_pages p where p.document_id = d.id) = d.page_count)`

/** 이 계정이 저장한 글자와 그림의 크기입니다. $1은 계정 번호입니다. */
const STORED_BYTES = `(
  select coalesce(sum(octet_length(p.text)), 0) from document_pages p
  join documents d on d.id = p.document_id where d.user_id = $1
) + (
  select coalesce(sum(octet_length(v.image)), 0) from document_previews v
  join documents d on d.id = v.document_id where d.user_id = $1
)`

const HOME = `case when d.home_tag_id is null then null else json_build_object(
  'name', (select name from tags where id = d.home_tag_id), 'why', d.home_why) end`
const TAGS = `coalesce((
  select json_agg(json_build_object('name', t.name, 'source', dt.source) order by dt.seq)
  from document_tags dt join tags t on t.id = dt.tag_id
  where dt.document_id = d.id and dt.removed_at is null
), '[]'::json)`

export function createLibrary(query: Query, userId: string) {
  /** 태그 이름을 만들고 문서에 붙입니다. 앱이 붙이는 태그는 지운 적이 있으면 건너뜁니다. */
  const attachTags = async (docId: string, tags: Tag[]) => {
    if (tags.length === 0) return
    await query(
      `with doc as (select id from documents where id = $2 and user_id = $1),
       input as (
         select distinct on (name) name, source, position
         from unnest($3::text[], $4::text[]) with ordinality as t(name, source, position)
         order by name, position
       ),
       named as (
         insert into tags (user_id, name) select $1, name from input where exists (select 1 from doc)
         on conflict (user_id, name) do update set name = excluded.name
         returning id, name
       )
       insert into document_tags (document_id, tag_id, source)
       select doc.id, named.id, input.source from doc, named join input using (name) order by input.position
       on conflict (document_id, tag_id) do update set source = excluded.source, removed_at = null
         where document_tags.removed_at is not null and excluded.source = 'manual'`,
      [userId, docId, tags.map((t) => t.name), tags.map((t) => t.source)],
    )
  }

  const tagsOf = async (docId: string): Promise<Tag[]> =>
    query<Tag>(
      `select t.name, dt.source from document_tags dt
       join tags t on t.id = dt.tag_id join documents d on d.id = dt.document_id
       where d.user_id = $1 and d.id = $2 and dt.removed_at is null order by dt.seq`,
      [userId, docId],
    )

  return {
    async list(): Promise<StoredDoc[]> {
      return query<StoredDoc>(
        `select d.id, d.title, d.type, d.hash, d.drive_file_id as "driveFileId", d.drive_linked as "driveLinked", d.page_count as "pageCount",
                d.status, d.mode, to_char(d.added_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "addedAt",
                ${SAVED} as saved,
                ${TAGS} as tags, d.summary, ${HOME} as home, d.tier_override as "tierPick",
                case when d.type = 'md' then coalesce(
                  (select left(p.text, ${EXCERPT}) from document_pages p where p.document_id = d.id and p.page_no = 1), ''
                ) else '' end as excerpt,
                exists (select 1 from document_previews v where v.document_id = d.id) as "hasPreview"
         from documents d where d.user_id = $1 order by d.added_at desc, d.id`,
        [userId],
      )
    },

    /** 문서 자리를 만듭니다. 같은 내용이 저장되다 만 적이 있으면 그 자리를 이어서 씁니다. (IN-03, ST-07) */
    async create(
      doc: Pick<StoredDoc, 'id' | 'title' | 'type' | 'hash' | 'pageCount' | 'addedAt' | 'mode'>,
    ): Promise<CreateResult> {
      const [existing] = await query<{ id: string; driveFileId: string | null; saved: boolean }>(
        `select d.id, d.drive_file_id as "driveFileId", ${SAVED} as saved from documents d where d.user_id = $1 and d.hash = $2`,
        [userId, doc.hash],
      )
      if (existing?.saved) return { state: 'duplicate' }
      if (existing) {
        await query(
          `update documents set page_count = $3, mode = $4, status = 'analyzing' where id = $2 and user_id = $1`,
          [userId, existing.id, doc.pageCount, doc.mode],
        )
        return { state: 'resumed', id: existing.id, driveFileId: existing.driveFileId }
      }
      const [created] = await query<{ id: string }>(
        `insert into documents (user_id, title, type, hash, page_count, status, added_at, id, mode)
         select $1, $2, $3, $4, $5, 'analyzing', $6, $8, $9
         where (select count(*) from documents where user_id = $1) < $7
         on conflict do nothing returning id`,
        [userId, doc.title, doc.type, doc.hash, doc.pageCount, doc.addedAt, LIMITS.documents, doc.id, doc.mode],
        userId,
      )
      if (created) return { state: 'created', id: created.id, driveFileId: null }
      // 자리가 없거나, 다른 창에서 같은 문서를 막 넣은 경우입니다.
      const [raced] = await query('select 1 from documents where user_id = $1 and hash = $2', [userId, doc.hash])
      return { state: raced ? 'duplicate' : 'full' }
    },

    /** 여러 쪽을 저장합니다. 계정의 저장량을 넘거나 내 문서가 아니면 저장하지 않고 false입니다. */
    async savePages(docId: string, pages: { no: number; text: string }[]): Promise<boolean> {
      if (pages.length === 0) return true
      const saved = await query(
        `with doc as (
           select id from documents where id = $2 and user_id = $1
             and page_count >= (select max(n) from unnest($3::int[]) n)
             and ${STORED_BYTES} + (select sum(octet_length(t)) from unnest($4::text[]) t) <= $5::bigint
         )
         insert into document_pages (document_id, page_no, text)
         select doc.id, input.no, input.text from doc, unnest($3::int[], $4::text[]) as input(no, text)
         on conflict (document_id, page_no) do update set text = excluded.text returning page_no`,
        [userId, docId, pages.map((p) => p.no), pages.map((p) => p.text), LIMITS.textBytes],
        userId,
      )
      return saved.length > 0
    },

    async attachOriginal(docId: string, driveFileId: string, linked = false): Promise<boolean> {
      const rows = await query('update documents set drive_file_id = $3, drive_linked = $4 where id = $2 and user_id = $1 returning id', [
        userId,
        docId,
        driveFileId,
        linked,
      ])
      return rows.length > 0
    },

    /** 저장한 글자를 쪽 순서대로 돌려줍니다. 내 문서가 아니면 빈 목록입니다. */
    async pages(docId: string): Promise<string[]> {
      const rows = await query<{ text: string }>(
        `select p.text from document_pages p join documents d on d.id = p.document_id
         where d.user_id = $1 and d.id = $2 order by p.page_no`,
        [userId, docId],
      )
      return rows.map((row) => row.text)
    },

    /** 붙인 뒤의 태그를 돌려줍니다. 지운 적이 있는 태그는 빠질 수 있습니다. */
    async addTags(docId: string, tags: Tag[]): Promise<Tag[]> {
      await attachTags(docId, tags)
      return tagsOf(docId)
    },

    /** 분석을 끝냅니다. 다른 창에서 이미 끝냈으면 태그를 더 붙이지 않습니다. (AI-02) */
    async finishAnalysis(docId: string, status: DocStatus, tags: Tag[], summary = ''): Promise<Tag[]> {
      const finished = await query(
        `update documents set status = $3, summary = $4
         where id = $2 and user_id = $1 and status = 'analyzing' returning id`,
        [userId, docId, status, summary],
      )
      if (finished.length > 0) await attachTags(docId, tags)
      return tagsOf(docId)
    },

    async removeTag(docId: string, name: string) {
      await query(
        `update document_tags dt set removed_at = now() from documents d, tags t
         where d.id = $2 and d.user_id = $1 and t.user_id = $1 and t.name = $3
           and dt.document_id = d.id and dt.tag_id = t.id`,
        [userId, docId, name],
      )
    },

    async topics(): Promise<{ names: string[]; asked: boolean }> {
      const [row] = await query<{ names: string[]; asked: boolean }>(
        `select topics_asked as asked,
                array(select name from tags where user_id = $1 and is_topic order by id) as names
         from users where id = $1`,
        [userId],
      )
      return row ?? { names: [], asked: false }
    },

    async markTopicsAsked() {
      await query('update users set topics_asked = true where id = $1', [userId])
    },

    async addTopics(names: string[]) {
      await query(
        `insert into tags (user_id, name, is_topic) select $1::uuid, name, true from unnest($2::text[]) with ordinality as t(name, position) order by position
         on conflict (user_id, name) do update set is_topic = true`,
        [userId, [...new Set(names)]],
      )
    },

    /** 첫 쪽 그림(WebP)을 저장합니다. 계정의 저장량을 넘거나 내 문서가 아니면 false입니다. */
    async savePreview(docId: string, image: Buffer, width: number, height: number): Promise<boolean> {
      const rows = await query(
        `insert into document_previews (document_id, image, width, height)
         select d.id, decode($3, 'base64'), $4, $5 from documents d
         where d.id = $2 and d.user_id = $1 and ${STORED_BYTES} + $6::bigint <= $7::bigint
         on conflict (document_id) do update set image = excluded.image, width = excluded.width, height = excluded.height
         returning document_id`,
        [userId, docId, image.toString('base64'), width, height, image.byteLength, LIMITS.textBytes],
        userId,
      )
      return rows.length > 0
    },

    async preview(docId: string): Promise<Buffer | null> {
      const [row] = await query<{ image: string }>(
        `select encode(v.image, 'base64') as image from document_previews v join documents d on d.id = v.document_id
         where d.user_id = $1 and d.id = $2`,
        [userId, docId],
      )
      return row ? Buffer.from(row.image, 'base64') : null
    },

    async packs(): Promise<BigPack[]> {
      return query<BigPack>(
        `select g.id, g.name, g.color, g.locked, json_agg(t.name order by t.id) as tags,
           coalesce(json_agg(json_build_object('tag', t.name, 'slot', t.pack_slot, 'tree', t.tree) order by t.pack_slot, t.id)
             filter (where t.pack_slot is not null and t.tree is not null), '[]') as covers
         from big_packs g join tags t on t.big_pack_id = g.id where g.user_id = $1 group by g.id order by min(t.id)`,
        [userId],
      )
    },

    /** 큰 팩과 대표 팩을 다시 맞추고 바뀐 것을 돌려줍니다. changed는 새로 넣었거나 태그를 고친 문서입니다. */
    async organize(changed: string[]): Promise<{ packs: BigPack[]; homes: Record<string, Home | null> }> {
      const [docs, saved] = await Promise.all([
        query<OrganizeDoc>(
          `select d.id, d.title, ${TAGS} as tags, ${HOME} as home from documents d
           where d.user_id = $1 order by d.added_at desc, d.id`,
          [userId],
        ),
        this.packs(),
      ])
      const { packs, homes } = await organize({
        docs,
        saved,
        changed: new Set(changed),
        newId: () => crypto.randomUUID(),
        readTexts: async (ids) => {
          const rows = await query<{ id: string; text: string }>(
            `select p.document_id as id, left(string_agg(left(p.text, ${HOME_TEXT}), ' ' order by p.page_no), ${HOME_TEXT}) as text
             from document_pages p join documents d on d.id = p.document_id
             where d.user_id = $1 and d.id = any($2::uuid[]) and p.page_no <= 30 group by p.document_id`,
            [userId, ids],
          )
          return new Map(rows.map((row) => [row.id, row.text]))
        },
      })

      const flat = (list: BigPack[]) => list.flatMap((g) => g.covers.map((c) => `${g.id} ${c.slot} ${c.tree} ${c.tag}`)).sort().join('\n')
      const changedPacks = flat(packs) !== flat(saved)
      if (changedPacks) {
        // 이미 있는 큰 팩의 이름과 색은 건드리지 않습니다.
        await query(
          `insert into big_packs (id, user_id, color) select id, $1, color from unnest($2::uuid[], $3::int[]) as t(id, color)
           on conflict (id) do nothing`,
          [userId, packs.map((g) => g.id), packs.map((g) => g.color)],
        )
        const members = packs.flatMap((g) => g.covers.map((c) => ({ id: g.id, ...c })))
        await query(
          `update tags t set big_pack_id = input.id, pack_slot = input.slot, tree = input.tree
           from tags me left join unnest($2::uuid[], $3::text[], $4::int[], $5::int[]) as input(id, name, slot, tree) on input.name = me.name
           where t.id = me.id and me.user_id = $1
             and (t.big_pack_id, t.pack_slot, t.tree) is distinct from (input.id, input.slot::smallint, input.tree::smallint)`,
          [userId, members.map((m) => m.id), members.map((m) => m.tag), members.map((m) => m.slot), members.map((m) => m.tree)],
        )
        await query(
          `delete from big_packs g where g.user_id = $1 and not exists (select 1 from tags t where t.big_pack_id = g.id)`,
          [userId],
        )
      }
      // 다시 불러왔을 때와 같은 순서로 돌려주어 큰 팩의 자리와 자동으로 붙는 이름이 바뀌지 않게 합니다.
      const stored = changedPacks ? await this.packs() : saved
      if (homes.size > 0) {
        const rows = [...homes]
        await query(
          `update documents d set home_tag_id = t.id, home_why = input.why
           from unnest($2::uuid[], $3::text[], $4::text[]) as input(id, name, why)
           left join tags t on t.user_id = $1 and t.name = input.name
           where d.id = input.id and d.user_id = $1
             -- 계산하는 사이에 직접 고른 값은 지킵니다.
             and (d.home_why is distinct from 'manual' or not exists (
               select 1 from document_tags dt
               where dt.document_id = d.id and dt.tag_id = d.home_tag_id and dt.removed_at is null
             ))`,
          [userId, rows.map(([id]) => id), rows.map(([, h]) => h?.name ?? null), rows.map(([, h]) => h?.why ?? null)],
        )
      }
      return { packs: stored, homes: Object.fromEntries(homes) }
    },

    /** 큰 팩의 이름이나 색을 직접 바꿉니다. 바꾼 큰 팩은 다시 묶을 때 지킵니다. (CP-03) */
    async updatePack(packId: string, change: { name?: string | null; color?: number }): Promise<boolean> {
      const rows = await query(
        `update big_packs set locked = true, name = case when $3 then $4 else name end, color = coalesce($5::int, color)
         where id = $2 and user_id = $1 returning id`,
        [userId, packId, change.name !== undefined, change.name ?? null, change.color ?? null],
      )
      return rows.length > 0
    },

    /** 대표 팩을 직접 고릅니다. 그 문서에 붙은 태그만 고를 수 있습니다. (CP-04) */
    async pickHome(docId: string, name: string): Promise<boolean> {
      const rows = await query(
        `update documents d set home_tag_id = t.id, home_why = 'manual' from document_tags dt join tags t on t.id = dt.tag_id
         where d.id = $2 and d.user_id = $1 and t.name = $3 and dt.document_id = d.id and dt.removed_at is null
         returning d.id`,
        [userId, docId, name],
      )
      return rows.length > 0
    },

    /** 카드 등급을 직접 고릅니다. null이면 자동으로 돌아갑니다. (CP-05) */
    async pickTier(docId: string, tier: Tier | null): Promise<boolean> {
      const rows = await query('update documents set tier_override = $3 where id = $2 and user_id = $1 returning id', [
        userId,
        docId,
        tier,
      ])
      return rows.length > 0
    },

    /** 문서와 글자, 태그를 지우고, 드라이브의 원본 번호를 돌려줍니다. (ST-05) */
    async deleteDocument(docId: string): Promise<{ driveFileId: string | null } | null> {
      const [row] = await query<{ driveFileId: string | null }>(
        'delete from documents where id = $2 and user_id = $1 returning drive_file_id as "driveFileId"',
        [userId, docId],
      )
      if (!row) return null
      // 다른 문서에 쓰인 적이 없는 태그의 이름도 남기지 않습니다. 처음에 고른 주제는 둡니다.
      await query(
        `delete from tags t where t.user_id = $1 and not t.is_topic
         and not exists (select 1 from document_tags dt where dt.tag_id = t.id)`,
        [userId],
      )
      return row
    },

    /**
     * 본문에서 찾아 문서마다 처음 나온 쪽과 앞뒤 글을 돌려줍니다. 대소문자는 구분하지 않습니다. (FD-08)
     * PDF에서 뽑은 글은 낱말 사이에서 줄이 바뀔 수 있어, 검색어의 빈칸은 줄바꿈과도 맞춥니다.
     */
    async search(text: string): Promise<(BodyHit & { id: string })[]> {
      const words = text.trim().split(/\s+/).filter(Boolean)
      if (words.length === 0) return []
      // 글자와 숫자가 아닌 것은 모두 보통 글자로 다룹니다. 정규식을 넣어도 통하지 않습니다.
      const pattern = words.map((word) => word.replace(/[^\p{L}\p{N}]/gu, '\\$&')).join('\\s+')
      const rows = await query<{ id: string; page: number; text: string }>(
        `select distinct on (p.document_id) p.document_id as id, p.page_no as page,
                substr(p.text, greatest(1, m.at - 60), 400) as text
         from documents d join document_pages p on p.document_id = d.id
         cross join lateral (select regexp_instr(p.text, $2, 1, 1, 0, 'i') as at) m
         where d.user_id = $1 and m.at > 0 order by p.document_id, p.page_no`,
        [userId, pattern],
      )
      return rows.flatMap(({ id, page, text: near }) => {
        const snippet = snippetOf(plainText(near), words.join(' '))
        return [{ id, page, ...(snippet ?? { before: '', match: words.join(' '), after: '' }) }]
      })
    },

    /** 오늘의 본문 검색을 하나 씁니다. 한도를 넘으면 false입니다. */
    async takeSearch(limit = LIMITS.searchesPerDay): Promise<boolean> {
      const rows = await query(
        `update users u set search_day = current_date, search_calls = case when u.search_day = current_date then u.search_calls + 1 else 1 end
         where u.id = $1 and (u.search_day is distinct from current_date or u.search_calls < $2) returning u.id`,
        [userId, limit],
      )
      return rows.length > 0
    },

    /** 이 사람의 모든 기록을 지웁니다. (ST-06) */
    async deleteAccount() {
      await query('delete from users where id = $1', [userId])
    },

    /**
     * 오늘의 AI 호출을 하나 씁니다. 한도를 넘으면 false이고, 그때는 제미나이를 부르지 않습니다.
     * 동시에 보내도 한도를 넘지 않게 한 문장으로 세고, 날짜는 제미나이의 하루 한도와 맞춥니다.
     */
    async takeAiCall(limit = LIMITS.aiCallsPerDay): Promise<boolean> {
      const rows = await query(
        `update users u set ai_day = today.day, ai_calls = case when u.ai_day = today.day then u.ai_calls + 1 else 1 end
         from (select (now() at time zone 'America/Los_Angeles')::date as day) today
         where u.id = $1 and (u.ai_day is distinct from today.day or u.ai_calls < $2) returning u.id`,
        [userId, limit],
      )
      return rows.length > 0
    },
  }
}

export type Library = ReturnType<typeof createLibrary>

/** 구글 계정 번호로 사람을 찾고, 없으면 만듭니다. 이메일은 바뀔 수 있어 구분에 쓰지 않습니다. */
/** 이미 가입한 사람은 언제나 들어오고, 처음 온 사람은 mayJoin일 때만 가입합니다. 들어오지 못하면 null입니다. (ST-10) */
export async function signIn(query: Query, googleId: string, email: string, mayJoin: boolean): Promise<string | null> {
  const [user] = await query<{ id: string }>(
    `insert into users (google_id, email)
     select $1::text, $2::text where $3::boolean or exists (select 1 from users where google_id = $1::text)
     on conflict (google_id) do update set email = excluded.email returning id`,
    [googleId, email, mayJoin],
  )
  return user?.id ?? null
}

/** 계정을 지운 뒤에 남은 쿠키로는 쓸 수 없게 합니다. */
export async function userEmail(query: Query, userId: string): Promise<string | null> {
  const [user] = await query<{ email: string }>('select email from users where id = $1', [userId])
  return user?.email ?? null
}

/** 화면을 여는 데 필요한 것을 한꺼번에 읽습니다. */
export async function readLibrary(library: Library) {
  const [docs, packs, topics] = await Promise.all([library.list(), library.packs(), library.topics()])
  return { docs, packs, topics }
}
