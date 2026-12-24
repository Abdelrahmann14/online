-- Grade codes: a code is generated for a grade and opens ANY one paid online
-- lecture of that grade, picked by the student when redeeming. Older lecture /
-- offer codes stay valid as they were.
--
-- Full history per code lives on the row itself: who generated it and when
-- (created_by / created_at), who used it and when (redeemed_by / redeemed_at),
-- and on which lecture (used_lecture_id; course and grade follow from it).

alter table voucher_batch drop constraint if exists voucher_batch_target_type_check;
alter table voucher_batch add constraint voucher_batch_target_type_check
    check (target_type in ('lecture', 'offer', 'grade'));
alter table voucher_batch add constraint voucher_batch_grade_ck
    check (target_type <> 'grade' or grade_id is not null);

alter table voucher drop constraint if exists voucher_target_type_check;
alter table voucher add constraint voucher_target_type_check
    check (target_type in ('lecture', 'offer', 'grade'));

alter table voucher drop constraint if exists voucher_target_ck;
alter table voucher add constraint voucher_target_ck check (
    (target_type = 'lecture' and lecture_id is not null and offer_id is null) or
    (target_type = 'offer'   and offer_id   is not null and lecture_id is null) or
    (target_type = 'grade'   and grade_id   is not null and lecture_id is null and offer_id is null)
);

-- The lecture a code was actually spent on (every type; backfilled below).
alter table voucher add column if not exists used_lecture_id uuid references lecture(id) on delete set null;
create index if not exists voucher_used_lecture_id_idx on voucher(used_lecture_id);
create index if not exists voucher_created_at_idx on voucher(created_at desc);

-- Backfill: a used lecture code was spent on its own lecture.
update voucher set used_lecture_id = lecture_id
where target_type = 'lecture' and status = 'used' and used_lecture_id is null;
