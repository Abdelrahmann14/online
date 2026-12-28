-- ============================================================================
-- V48__exam_one_device_answers_time.sql - three decisions of the owner
-- (2026-12-28).
--
-- quiz_attempt.device_key / device_seen_at: a running exam is open on one
-- device at a time. The key is a hash of the sign-in the attempt is open with;
-- seen_at is when that page was last heard from. Another device may go on with
-- the attempt only once the first has been silent for a while.
--
-- exam.answers_mode: whether students see the right answers after every
-- attempt, or only once they used all of them. "The last attempt" means
-- nothing without a limit, hence the second check. Existing exams keep what
-- they did: after every attempt.
--
-- An exam without a question students can be asked (text or picture) is never
-- published. The server has refused it since V33, which had published every
-- exam that existed then: those go back to being drafts. What students
-- already did with them stays.
--
-- Forward-only, idempotent.
-- ============================================================================

alter table quiz_attempt add column if not exists device_key varchar(64);
alter table quiz_attempt add column if not exists device_seen_at timestamptz;

alter table exam add column if not exists answers_mode varchar(20) not null default 'each_attempt';

alter table exam drop constraint if exists exam_answers_mode_check;
alter table exam add constraint exam_answers_mode_check
    check (answers_mode in ('each_attempt', 'last_attempt'));
alter table exam drop constraint if exists exam_answers_last_check;
alter table exam add constraint exam_answers_last_check
    check (answers_mode <> 'last_attempt' or max_attempts is not null);

update lecture_item i set published_at = null
 where i.type = 'exam' and i.published_at is not null
   and not exists (select 1 from question q
                   where q.exam_item_id = i.id
                     and (q.image_updated_at is not null or coalesce(q.text, '') ~ '\S'));
