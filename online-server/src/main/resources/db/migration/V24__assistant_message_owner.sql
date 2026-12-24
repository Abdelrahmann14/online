-- ============================================================================
-- V24__assistant_message_owner.sql - a message's owner is its thread's owner.
-- assistant_message.user_id (from V22) is redundant since V23 put messages in
-- threads, and it blocked inserts that only name the thread.
-- ============================================================================

drop index if exists assistant_message_daily_idx;
alter table assistant_message drop column user_id;
-- The daily question count walks a student's threads, then their questions.
create index assistant_message_user_questions_idx on assistant_message (thread_id, created_at) where role = 'user';
