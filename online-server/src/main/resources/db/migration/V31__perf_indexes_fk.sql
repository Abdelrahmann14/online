-- ============================================================================
-- V31__perf_indexes_fk.sql - performance pass (2026-10-11).
--
-- Foreign-key columns without an index: every delete of the parent (a lecture
-- item, a user, a role, a permission) scanned the whole child table, and the
-- per-item / per-role lookups below did the same.
-- ============================================================================

-- Children of lecture_item (cascade on delete; per-video / per-exam lookups).
create index if not exists video_comment_item_idx    on video_comment (video_item_id);
create index if not exists video_view_item_idx       on video_view (video_item_id);
create index if not exists video_completion_item_idx on video_completion (video_item_id);
create index if not exists video_note_item_idx       on video_note (video_item_id);
create index if not exists quiz_attempt_exam_idx     on quiz_attempt (exam_item_id);

-- Children of app_user not led by user_id.
create index if not exists video_comment_author_idx  on video_comment (author_id);

-- RBAC: "who has role X / permission Y" (student counts, staff lookups).
create index if not exists user_role_role_idx             on user_role (role_id);
create index if not exists role_permission_permission_idx on role_permission (permission_id);
create index if not exists user_permission_permission_idx on user_permission (permission_id);

-- Code batches point at a grade / lecture / offer (delete checks).
create index if not exists voucher_batch_grade_idx   on voucher_batch (grade_id);
create index if not exists voucher_batch_lecture_idx on voucher_batch (lecture_id);
create index if not exists voucher_batch_offer_idx   on voucher_batch (offer_id);

-- The student bell (NewLectureService.recent): first content of each lecture
-- (min created_at) and content added later, per lecture, read as an index range.
create index if not exists lecture_item_lecture_created_idx on lecture_item (lecture_id, created_at);
create index if not exists material_lecture_created_idx     on material (lecture_id, created_at);

-- The bell's teacher replies, polled every 30 s per open student tab.
create index if not exists video_comment_student_replies_idx
    on video_comment (student_id, created_at desc) where from_staff;

-- Dashboard date ranges (every load scanned these whole tables).
create index if not exists video_view_viewed_at_idx             on video_view (viewed_at);
create index if not exists video_completion_completed_at_idx    on video_completion (completed_at);
create index if not exists enrollment_created_at_idx            on enrollment (created_at);
create index if not exists quiz_attempt_submitted_at_idx        on quiz_attempt (submitted_at) where submitted_at is not null;

-- Members list: newest first, optionally within a signup date range.
create index if not exists app_user_created_at_idx on app_user (created_at desc);

-- Codes audit: filter by who generated them, search inside the code.
create index if not exists voucher_created_by_idx on voucher (created_by);
create index if not exists voucher_code_trgm_idx  on voucher using gin (code gin_trgm_ops);

-- Redundant: covered by a wider index with the same leading column(s).
--   lecture (course_id)                  <- lecture (course_id, created_at desc)
--   quiz_attempt (user_id, exam_item_id) <- unique (user_id, exam_item_id, attempt_no)
--   lecture_item (lecture_id)            <- lecture_item (lecture_id, created_at)
--   material (lecture_id)                <- material (lecture_id, created_at)
drop index if exists lecture_course_id_idx;
drop index if exists quiz_attempt_user_exam_idx;
drop index if exists lecture_item_lecture_id_idx;
drop index if exists material_lecture_id_idx;
