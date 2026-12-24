-- ============================================================================
-- V34__attempt_snapshot.sql - exam edits apply only to NEW attempts.
--
-- quiz_attempt.snapshot (jsonb) freezes, at attempt start, everything grading
-- and review need: duration, pass percentage and the questions in the
-- attempt's order, each with its text, image version, points and choices
-- (with which are correct). Timer, autosave, grading, the sweeper, results
-- and review read the snapshot, so a teacher's later edit (or delete) of a
-- question, choice, points, pass mark or duration never touches a running or
-- finished attempt.
--
-- Shape: {"duration_minutes":int,"pass_percentage":int,
--         "questions":[{"id":uuid,"text":str,"points":int,"image_version":ms|null,
--                       "choices":[{"id":uuid,"text":str,"correct":bool}]}]}
--
-- Existing attempts are backfilled from the current data (what they were
-- graded / would be graded against today). quiz_answer no longer references
-- question / choice: a deleted question or choice must not delete or null a
-- student's saved answer, the snapshot still knows it.
--
-- Backup: backups/online-before-V33-20261210.dump
-- ============================================================================

alter table quiz_attempt add column if not exists snapshot jsonb;

update quiz_attempt a set snapshot = jsonb_build_object(
        'duration_minutes', e.duration_minutes,
        'pass_percentage', e.pass_percentage,
        'questions', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'id', q.id,
                       'text', coalesce(q.text, ''),
                       'points', q.points,
                       'image_version', case when q.image_updated_at is null then null
                                             else floor(extract(epoch from q.image_updated_at) * 1000)::bigint end,
                       'choices', coalesce((
                           select jsonb_agg(jsonb_build_object('id', c.id, 'text', c.text, 'correct', c.is_correct)
                                            order by c.sort_order)
                           from choice c where c.question_id = q.id), '[]'::jsonb))
                   order by coalesce(array_position(a.question_order, q.id), 1000000 + q.sort_order))
            from question q where q.exam_item_id = a.exam_item_id), '[]'::jsonb))
from exam e
where e.lecture_item_id = a.exam_item_id and a.snapshot is null;

alter table quiz_answer drop constraint if exists quiz_answer_question_id_fkey;
alter table quiz_answer drop constraint if exists quiz_answer_choice_id_fkey;

do $$
begin
    if exists (select 1 from quiz_attempt where snapshot is null) then
        raise exception 'V34 postcondition failed: attempt without snapshot';
    end if;
    if exists (select 1 from pg_constraint where conname in ('quiz_answer_question_id_fkey', 'quiz_answer_choice_id_fkey')) then
        raise exception 'V34 postcondition failed: quiz_answer still cascades from question/choice';
    end if;
end $$;
