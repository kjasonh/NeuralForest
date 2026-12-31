-- NeuralForest의 표 일곱 개 (PRD 10-3). 여러 번 실행해도 됩니다.

create table if not exists users (
  id           uuid primary key default gen_random_uuid(),
  google_id    text not null unique,
  email        text not null,
  created_at   timestamptz not null default now(),
  topics_asked boolean not null default false,
  -- 계정별 하루 AI 호출 수 (개발 계획 3-1). 날짜가 바뀌면 다시 셉니다.
  ai_day       date,
  ai_calls     integer not null default 0
);

create table if not exists documents (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references users(id) on delete cascade,
  title         text not null,
  type          text not null check (type in ('pdf', 'md')),
  hash          text not null check (hash ~ '^[0-9a-f]{64}$'),
  drive_file_id text,
  page_count    integer not null check (page_count > 0),
  status        text not null check (status in ('analyzing', 'done', 'no_text')),
  -- 어느 버튼으로 넣었는지. rule이면 분석을 이어 할 때도 AI에 보내지 않습니다.
  mode          text not null check (mode in ('ai', 'rule')),
  added_at      timestamptz not null default now(),
  unique (user_id, hash)
);
create index if not exists documents_by_user on documents (user_id, added_at desc);

create table if not exists document_pages (
  document_id uuid not null references documents(id) on delete cascade,
  page_no     integer not null check (page_no > 0),
  text        text not null,
  primary key (document_id, page_no)
);

create table if not exists tags (
  id       bigint generated always as identity primary key,
  user_id  uuid not null references users(id) on delete cascade,
  name     text not null check (char_length(name) between 1 and 20),
  is_topic boolean not null default false,
  unique (user_id, name)
);

create table if not exists document_tags (
  -- 붙인 순서대로 보여 주는 데 씁니다.
  seq         bigint generated always as identity,
  document_id uuid not null references documents(id) on delete cascade,
  tag_id      bigint not null references tags(id) on delete cascade,
  source      text not null check (source in ('ai', 'rule', 'manual')),
  -- 지운 태그를 기억해, 앱이 다시 붙이지 않게 합니다. (AI-03)
  removed_at  timestamptz,
  primary key (document_id, tag_id)
);
create index if not exists document_tags_by_tag on document_tags (tag_id);

-- 큰 팩: 함께 쓰이는 태그끼리 묶은 것. 이름이 비어 있으면 든 카드팩의 이름을 잇습니다.
create table if not exists big_packs (
  id      uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  name    text check (char_length(name) between 1 and 60),
  color   smallint not null check (color between 0 and 11),
  -- 이름이나 색을 직접 바꾼 묶음은 다시 묶을 때 지킵니다.
  locked  boolean not null default false
);
create index if not exists big_packs_by_user on big_packs (user_id);

-- PDF 첫 쪽 그림(WebP). 목록을 읽을 때 함께 읽지 않습니다.
create table if not exists document_previews (
  document_id uuid primary key references documents(id) on delete cascade,
  image       bytea not null,
  width       integer not null check (width > 0),
  height      integer not null check (height > 0)
);

-- 이미 만든 표에 더한 칸입니다.
alter table tags add column if not exists big_pack_id uuid references big_packs(id) on delete set null;
-- 카드팩의 자리와 표지의 나무. 한번 정하면 문서를 더 넣어도 바뀌지 않습니다.
alter table tags add column if not exists pack_slot smallint check (pack_slot >= 0);
alter table tags add column if not exists tree smallint check (tree between 0 and 39);
alter table documents add column if not exists summary text not null default '';
alter table documents add column if not exists home_tag_id bigint references tags(id) on delete set null;
alter table documents add column if not exists home_why text check (home_why in ('one', 'said', 'near', 'manual'));
-- 직접 고른 카드 등급. 비어 있으면 자동입니다.
alter table documents add column if not exists tier_override smallint check (tier_override between 0 and 4);
-- 계정별 하루 본문 검색 수 (개발 계획 3-1)
alter table users add column if not exists search_day date;
alter table users add column if not exists search_calls integer not null default 0;
-- 드라이브에서 고른 파일을 원본으로 연결했는지. 앱이 올린 것이 아니므로 앱에서 지우지 않습니다. (IN-09)
alter table documents add column if not exists drive_linked boolean not null default false;
