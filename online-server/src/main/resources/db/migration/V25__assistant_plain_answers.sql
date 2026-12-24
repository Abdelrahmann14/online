-- ============================================================================
-- V25__assistant_plain_answers.sql - the smart assistant answers in words only.
--
-- Answers no longer carry buttons or source links: where something is gets
-- written into the answer itself. And a conversation's context is compacted
-- on the fly (older turns shrink to the questions asked), so no stored summary.
-- ============================================================================

alter table assistant_message drop column sources;
alter table assistant_message drop column actions;
alter table assistant_thread drop column summary;
alter table assistant_thread drop column summary_until;
