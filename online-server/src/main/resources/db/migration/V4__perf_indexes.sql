-- ============================================================================
-- V4__perf_indexes.sql - performance/tuning pass.
--
-- V1 already covers every FK child column, the member-search trigram GINs, the
-- list-order composite, and the hot partial indexes (voucher unused code,
-- active enrollment by lecture). This pass adds indexes for the Phase 6 admin
-- dashboard aggregates so they stay index-served as data grows:
--   * enrollment grouped by (status, source)   -> source donut
--   * voucher grouped by status                 -> voucher-status donut + totals
--
-- Forward-only, idempotent. Postcondition asserts both indexes exist.
-- ============================================================================

create index if not exists enrollment_status_source_idx on enrollment (status, source);
create index if not exists voucher_status_idx           on voucher (status);

do $$
begin
    if (select count(*) from pg_indexes
        where schemaname = 'public'
          and indexname in ('enrollment_status_source_idx', 'voucher_status_idx')) <> 2 then
        raise exception 'V4 postcondition failed: dashboard indexes missing';
    end if;
end $$;
