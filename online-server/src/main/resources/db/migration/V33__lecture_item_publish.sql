-- ============================================================================
-- V33__lecture_item_publish.sql - draft / published lecture items.
--
-- lecture_item.published_at: null = draft (students never see or start it, it
-- does not hold the item sequence and nothing is announced); otherwise the
-- moment it was (last) published, which is also when the student bell and the
-- device push announce it. Every existing item stays published, at its
-- creation time, so nothing already announced is announced again.
--
-- Forward-only, idempotent. Backup: backups/online-before-V33-20261210.dump
-- ============================================================================

alter table lecture_item add column if not exists published_at timestamptz;

update lecture_item set published_at = created_at where published_at is null;

create index if not exists lecture_item_published_at_idx on lecture_item(published_at);

do $$
begin
    if exists (select 1 from lecture_item where published_at is null) then
        raise exception 'V33 postcondition failed: existing items left unpublished';
    end if;
end $$;
