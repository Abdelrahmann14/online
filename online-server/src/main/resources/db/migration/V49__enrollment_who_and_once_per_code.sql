-- ============================================================================
-- V49__enrollment_who_and_once_per_code.sql - who opened or took back a lecture
-- by hand, and one lecture per grade code held by the database itself.
--
-- enrollment.granted_by: the staff account that gave the lecture by hand (null:
-- a code, a free lecture the student took, or a row older than this file).
-- enrollment.revoked_by / revoked_at: who took it back last, and when. Until now
-- neither left any record.
--
-- A grade or lecture code opens ONE lecture (an offer's code opens several, with
-- source 'offer'). Redeeming already locks the code; the unique index makes a
-- second lecture on the same code impossible whatever the application does.
--
-- Additive, plus three indexes that another index already covers:
--   voucher (code) where unused <- unique (code)
--   voucher (status)            <- voucher (status, created_at desc)
--   enrollment (user_id)        <- unique (user_id, lecture_id)
-- ============================================================================

alter table enrollment add column if not exists granted_by varchar(120);
alter table enrollment add column if not exists revoked_by varchar(120);
alter table enrollment add column if not exists revoked_at timestamptz;

create unique index if not exists enrollment_one_per_code_uidx on enrollment (voucher_id) where source = 'voucher';

drop index if exists voucher_code_unused_idx;
drop index if exists voucher_status_idx;
drop index if exists enrollment_user_id_idx;
