-- New-lecture notices in the student's header bell («حصة جديدة نزلت»).
--
-- lecture.published_at   = when the lecture first became visible to students
--                          (created active, or first switched to active). It
--                          never moves after that: hiding and re-showing a
--                          lecture does not announce it again.
-- app_user.lectures_seen_at = the student last cleared these notices; anything
--                          announced after it is unread. Null = never cleared
--                          (unread then counts from the signup time).
-- No per-student rows: the bell is derived from the student's grade courses.

alter table lecture  add column published_at     timestamptz;
alter table app_user add column lectures_seen_at timestamptz;

-- Lectures already visible count as published when they were created.
update lecture set published_at = created_at where status = 'active';

-- Everyone already here has "seen" what exists today, so the first deploy
-- doesn't light up every bell with the past month's lectures.
update app_user set lectures_seen_at = now();

-- The bell reads recent published lectures per course.
create index lecture_published_idx on lecture (course_id, published_at) where published_at is not null;
