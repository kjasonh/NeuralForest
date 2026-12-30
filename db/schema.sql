-- NeuralForest의 표 다섯 개 (PRD 10-3). 여러 번 실행해도 됩니다.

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
