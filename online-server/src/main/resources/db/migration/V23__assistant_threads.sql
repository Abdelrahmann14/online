-- ============================================================================
-- V23__assistant_threads.sql - the smart assistant: one assistant for the whole
-- platform (not per course), with separate conversations and pictures.
--
-- assistant_thread:  a student's conversation. `summary` holds the compacted
--                    gist of everything before `summary_until`, so a long chat
--                    stays small enough for the model while it keeps context.
-- assistant_message: now belongs to a thread instead of a course, may carry a
--                    picture the student asked about, and the buttons (`actions`)
--                    the answer offered.
-- Existing V22 messages move into one thread per (student, course).
-- ============================================================================

create table assistant_thread (
    id              uuid primary key default gen_random_uuid(),
    user_id         uuid        not null references app_user(id) on delete cascade,
    title           text        not null check (char_length(title) between 1 and 120),
    summary         text,
    summary_until   timestamptz,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);
create index assistant_thread_owner_idx on assistant_thread (user_id, updated_at desc);
alter table assistant_thread enable row level security;

alter table assistant_message add column thread_id uuid references assistant_thread(id) on delete cascade;
alter table assistant_message add column image bytea;
alter table assistant_message add column image_type text;
alter table assistant_message add column actions jsonb;

-- Old per-course chats become threads named after the course.
create temporary table v22_threads on commit drop as
select gen_random_uuid() as id, m.user_id, m.course_id, min(m.created_at) as created_at, max(m.created_at) as updated_at
from assistant_message m group by m.user_id, m.course_id;

insert into assistant_thread (id, user_id, title, created_at, updated_at)
select t.id, t.user_id, left(coalesce(c.name, 'محادثة'), 120), t.created_at, t.updated_at
from v22_threads t left join course c on c.id = t.course_id;

update assistant_message m set thread_id = t.id
from v22_threads t where t.user_id = m.user_id and t.course_id = m.course_id;

drop index assistant_message_thread_idx;
alter table assistant_message drop column course_id;
alter table assistant_message alter column thread_id set not null;
create index assistant_message_thread_idx on assistant_message (thread_id, created_at);
