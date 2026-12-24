-- Removes the sample courses added on 2026-12-24 (120 courses). Every sample id
-- starts with de300000-, so nothing else is touched. Lectures, videos, covers and
-- student activity on them go with the course (on delete cascade); codes made for
-- a sample lecture do not cascade, so they are removed first.
\set ON_ERROR_STOP on
begin;
delete from voucher       where lecture_id::text like 'de300000-%';
delete from voucher_batch where lecture_id::text like 'de300000-%';
delete from course        where id::text like 'de300000-%';
commit;
