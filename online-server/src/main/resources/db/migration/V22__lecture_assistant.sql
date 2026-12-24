-- ============================================================================
-- V22__lecture_assistant.sql - automatic transcripts + the course assistant.
--
-- video_transcript: one row per video, created by the backend's sync job. The
--                   audio is pulled from YouTube by the self-hosted Whisper
--                   service; staff can correct the text. Staff only: no
--                   student endpoint ever reads this table.
-- transcript_chunk: the transcript cut into ~1 minute passages, each with its
--                   Qwen3 embedding (float32 little-endian, L2-normalized),
--                   searched when a student asks the assistant.
-- assistant_message: a student's conversation with the assistant, one thread
--                   per (student, course). Also counts the daily question cap.
-- ============================================================================

create table video_transcript (
    video_item_id   uuid primary key references lecture_item(id) on delete cascade,
    -- The YouTube id this transcript was made from; a changed link resets it.
    external_ref    text        not null,
    status          text        not null default 'pending'
                    check (status in ('pending', 'queued', 'indexing', 'done', 'failed')),
    job_id          text,
    -- What Whisper says it is doing while queued: queued / downloading / running.
    stage           text,
    progress        real        not null default 0,
    error           text,
    -- [{"start": 12.3, "end": 15.9, "text": "..."}]
    segments        jsonb,
    edited          boolean     not null default false,
    attempts        integer     not null default 0,
    indexed_at      timestamptz,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);
create index video_transcript_open_idx on video_transcript (status) where status in ('pending', 'queued', 'indexing');

create table transcript_chunk (
    id              uuid primary key default gen_random_uuid(),
    video_item_id   uuid        not null references lecture_item(id) on delete cascade,
    seq             integer     not null,
    start_sec       integer     not null,
    end_sec         integer     not null,
    body            text        not null,
    embedding       bytea       not null,
    constraint transcript_chunk_seq_uidx unique (video_item_id, seq)
);

create table assistant_message (
    id              uuid primary key default gen_random_uuid(),
    user_id         uuid        not null references app_user(id) on delete cascade,
    course_id       uuid        not null references course(id) on delete cascade,
    role            text        not null check (role in ('user', 'assistant')),
    body            text        not null check (char_length(body) between 1 and 8000),
    -- Passages the answer was grounded on (assistant rows only).
    sources         jsonb,
    created_at      timestamptz not null default now()
);
create index assistant_message_thread_idx on assistant_message (user_id, course_id, created_at);
create index assistant_message_daily_idx on assistant_message (user_id, created_at) where role = 'user';

alter table video_transcript  enable row level security;
alter table transcript_chunk  enable row level security;
alter table assistant_message enable row level security;

insert into permission (code) values ('read:lecture:transcripts'), ('update:lecture:transcripts')
on conflict (code) do nothing;

insert into role_permission (role_id, permission_id)
select r.id, p.id from role r cross join permission p
where r.name in ('SUPER_ADMIN', 'ADMIN')
  and p.code in ('read:lecture:transcripts', 'update:lecture:transcripts')
on conflict do nothing;
