-- ============================================================================
-- V12__video_notes_comments.sql - student notes + private questions on videos.
--
-- video_note:    a student's own running notes under a video (one after the
--                other), optionally pinned to a moment of the video. Only the
--                student ever reads them; they download them as a summary.
-- video_comment: a private thread per (student, video) between that student
--                and the staff. Students never see each other's threads.
--                from_staff marks replies; the *_read_at columns drive the
--                staff "new questions" badge and the student's unread replies.
-- ============================================================================

create table video_note (
    id              uuid primary key default gen_random_uuid(),
    user_id         uuid        not null references app_user(id) on delete cascade,
    video_item_id   uuid        not null references lecture_item(id) on delete cascade,
    body            text        not null check (char_length(body) between 1 and 2000),
    at_seconds      integer     check (at_seconds >= 0),
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);
create index video_note_owner_idx on video_note (user_id, video_item_id, created_at);

create table video_comment (
    id              uuid primary key default gen_random_uuid(),
    student_id      uuid        not null references app_user(id) on delete cascade,
    video_item_id   uuid        not null references lecture_item(id) on delete cascade,
    author_id       uuid        references app_user(id) on delete set null,
    from_staff      boolean     not null default false,
    body            text        not null check (char_length(body) between 1 and 2000),
    at_seconds      integer     check (at_seconds >= 0),
    created_at      timestamptz not null default now(),
    staff_read_at   timestamptz,
    student_read_at timestamptz
);
create index video_comment_thread_idx on video_comment (student_id, video_item_id, created_at);
-- Unread student questions (the staff badge) are looked up constantly.
create index video_comment_unread_idx on video_comment (created_at) where not from_staff and staff_read_at is null;

alter table video_note    enable row level security;
alter table video_comment enable row level security;

insert into permission (code) values ('read:comments'), ('reply:comments')
on conflict (code) do nothing;

insert into role_permission (role_id, permission_id)
select r.id, p.id from role r cross join permission p
where r.name in ('SUPER_ADMIN', 'ADMIN')
  and p.code in ('read:comments', 'reply:comments')
on conflict do nothing;
