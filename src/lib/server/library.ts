import 'server-only'
import type { DocStatus, DocType, ImportMode, Tag } from '@/lib/documents/types'
import type { Query } from './db'

/*
 * 한 사람의 보관함을 읽고 쓰는 유일한 곳입니다.
 * 모든 함수가 userId를 받아 SQL 안에서 주인을 확인합니다. (ST-04)
 * 남의 문서 번호를 넣으면 없는 문서와 똑같이 처리합니다.
 */

export const LIMITS = {
  documents: 1_000,
  pagesPerDocument: 3_000,
  /** 계정 하나가 저장할 수 있는 글자의 크기 */
  textBytes: 60 * 1024 * 1024,
  aiCallsPerDay: 100,
}

export interface StoredDoc {
  id: string
  title: string
  type: DocType
  hash: string
  driveFileId: string | null
  pageCount: number
  status: DocStatus
  mode: ImportMode
  addedAt: string
  /** 원본과 글자가 모두 저장됐는지 (ST-08) */
  saved: boolean
  tags: Tag[]
}

/** resumed면 저장되다 만 문서를 이어서 씁니다. 원본이 이미 드라이브에 있으면 다시 올리지 않습니다. */
export type CreateResult =
  | { state: 'created' | 'resumed'; id: string; driveFileId: string | null }
  | { state: 'duplicate' | 'full' }

/** 원본 번호가 있고, 저장된 쪽수가 전체 쪽수와 같아야 저장된 것입니다. */
const SAVED = `(d.drive_file_id is not null
  and (select count(*) from document_pages p where p.document_id = d.id) = d.page_count)`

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
        `select d.id, d.title, d.type, d.hash, d.drive_file_id as "driveFileId", d.page_count as "pageCount",
                d.status, d.mode, to_char(d.added_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "addedAt",
                ${SAVED} as saved,
                coalesce((
                  select json_agg(json_build_object('name', t.name, 'source', dt.source) order by dt.seq)
                  from document_tags dt join tags t on t.id = dt.tag_id
                  where dt.document_id = d.id and dt.removed_at is null
                ), '[]'::json) as tags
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
             and (
               select coalesce(sum(octet_length(p.text)), 0) from document_pages p
               join documents d on d.id = p.document_id where d.user_id = $1
             ) + (select sum(octet_length(t)) from unnest($4::text[]) t) <= $5::bigint
         )
         insert into document_pages (document_id, page_no, text)
         select doc.id, input.no, input.text from doc, unnest($3::int[], $4::text[]) as input(no, text)
         on conflict (document_id, page_no) do update set text = excluded.text returning page_no`,
        [userId, docId, pages.map((p) => p.no), pages.map((p) => p.text), LIMITS.textBytes],
      )
      return saved.length > 0
    },

    async attachOriginal(docId: string, driveFileId: string): Promise<boolean> {
      const rows = await query('update documents set drive_file_id = $3 where id = $2 and user_id = $1 returning id', [
        userId,
        docId,
        driveFileId,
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
    async finishAnalysis(docId: string, status: DocStatus, tags: Tag[]): Promise<Tag[]> {
      const finished = await query(
        `update documents set status = $3 where id = $2 and user_id = $1 and status = 'analyzing' returning id`,
        [userId, docId, status],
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

    /** 문서와 글자, 태그를 지우고, 휴지통으로 옮길 원본 번호를 돌려줍니다. (ST-05) */
    async deleteDocument(docId: string): Promise<{ driveFileId: string | null } | null> {
      const [row] = await query<{ driveFileId: string | null }>(
        'delete from documents where id = $2 and user_id = $1 returning drive_file_id as "driveFileId"',
        [userId, docId],
      )
      return row ?? null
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
export async function signIn(query: Query, googleId: string, email: string): Promise<string> {
  const [user] = await query<{ id: string }>(
    `insert into users (google_id, email) values ($1, $2)
     on conflict (google_id) do update set email = excluded.email returning id`,
    [googleId, email],
  )
  return user.id
}

/** 계정을 지운 뒤에 남은 쿠키로는 쓸 수 없게 합니다. */
export async function userEmail(query: Query, userId: string): Promise<string | null> {
  const [user] = await query<{ email: string }>('select email from users where id = $1', [userId])
  return user?.email ?? null
}
