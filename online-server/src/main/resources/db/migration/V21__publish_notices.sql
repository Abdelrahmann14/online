-- ============================================================================
-- V21__publish_notices.sql - the student bell announces everything new:
-- courses, lectures, offers, and content added to a lecture later.
--
-- course.published_at / offer.published_at = first time students could see it
-- (created active, or first switched to active). Same rule as
-- lecture.published_at (V17): it never moves, so hiding and re-showing does
-- not announce it again. The bell is derived, so anything deleted or switched
-- off drops out of it by itself.
-- ============================================================================

alter table course add column published_at timestamptz;
alter table offer  add column published_at timestamptz;

-- Already visible ones count as published when they were created.
update course set published_at = created_at where status = 'active';
update offer  set published_at = created_at where status = 'active';
