-- ============================================================================
-- V47__exam_old_images_one_running.sql
--
-- question_image_old: the snapshot of an attempt (V34) keeps a question's
-- text and choices but only the VERSION of its picture. Replacing or removing
-- the picture, or deleting the question, therefore changed what running and
-- finished attempts showed. The picture that is taken away now moves here,
-- keyed by that version, and those attempts keep reading it. No foreign key
-- to question on purpose: the question itself may be gone.
--
-- quiz_attempt_one_running_uidx: at most one unfinished attempt per student
-- and exam, whatever the code does.
--
-- quiz_answer: the indexes on question_id and choice_id only served the
-- foreign keys dropped in V34; the one on attempt_id repeats the start of
-- quiz_answer_choice_uidx. Every autosave paid for all three.
--
-- Forward-only, idempotent.
-- ============================================================================

create table if not exists question_image_old (
    question_id  uuid         not null,
    version_ms   bigint       not null,
    exam_item_id uuid         not null references lecture_item(id) on delete cascade,
    image        bytea        not null,
    image_type   varchar(40),
    replaced_at  timestamptz  not null default now(),
    primary key (question_id, version_ms)
);
create index if not exists question_image_old_exam_idx on question_image_old (exam_item_id);

-- Same rule as every other table (V3): nobody but the server's own role.
alter table question_image_old enable row level security;

-- Older doubles, if any: only the newest unfinished attempt stays open.
update quiz_attempt a
   set status = 'expired', auto_submitted = true, submitted_at = now(), score_pct = 0, passed = false
 where a.status = 'in_progress'
   and exists (select 1 from quiz_attempt b
               where b.user_id = a.user_id and b.exam_item_id = a.exam_item_id
                 and b.status = 'in_progress' and b.attempt_no > a.attempt_no);

create unique index if not exists quiz_attempt_one_running_uidx
    on quiz_attempt (user_id, exam_item_id) where status = 'in_progress';

drop index if exists quiz_answer_question_id_idx;
drop index if exists quiz_answer_choice_id_idx;
drop index if exists quiz_answer_attempt_id_idx;
