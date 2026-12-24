-- ============================================================================
-- V15__exam_v2.sql - exams v2: points, question images, multi-select answers,
-- autosave, random question order, graded time-outs, result visibility.
--
-- question   : text optional (image-only questions), points 1..100, the image
--              bytes (sanitized JPEG, read by id only - list queries never
--              select the column), image_updated_at = client cache version.
-- quiz_answer: one row PER CHOSEN CHOICE (multi-select). Unanswered = no rows.
--              Old rows (one per question, choice_id possibly null) stay valid.
-- quiz_attempt: per-attempt random question order + graded totals. Old rows
--              keep question_order null (-> question sort_order).
-- exam       : when the student may see the score/review.
-- ============================================================================

alter table question alter column text drop not null;
alter table question
    add column points           int not null default 1,
    add column image            bytea,
    add column image_type       varchar(40),
    add column image_updated_at timestamptz;
alter table question add constraint question_points_check check (points between 1 and 100);

alter table quiz_answer drop constraint quiz_answer_uidx;
alter table quiz_answer add constraint quiz_answer_choice_uidx unique (attempt_id, question_id, choice_id);
alter table quiz_answer add column answered_at timestamptz not null default now();

alter table quiz_attempt
    add column question_order     uuid[],
    add column score_points       numeric(7,2),
    add column total_points       numeric(7,2),
    add column correct_count      int,
    add column total_count        int,
    add column time_spent_seconds int,
    add column auto_submitted     boolean not null default false;

-- Finished attempts from before v2: time spent is known from the timestamps.
update quiz_attempt a
   set time_spent_seconds = greatest(0, least(
           extract(epoch from (a.submitted_at - a.started_at))::int,
           case when e.duration_minutes > 0 then e.duration_minutes * 60 else 2147483647 end))
  from exam e
 where e.lecture_item_id = a.exam_item_id
   and a.submitted_at is not null;

-- The overdue-attempt sweeper only ever looks at in-progress rows.
create index quiz_attempt_in_progress_idx on quiz_attempt(started_at) where status = 'in_progress';

alter table exam
    add column result_mode varchar(20) not null default 'on_submit',
    add column result_at   timestamptz;
alter table exam add constraint exam_result_mode_check
    check (result_mode in ('on_submit', 'at_time', 'hidden'));
alter table exam add constraint exam_result_at_check
    check (result_mode <> 'at_time' or result_at is not null);
