-- ============================================================================
-- V35__voucher_void_audit.sql - who stopped a code, and when.
--
-- voucher.status 'void' already exists (V1 check). Staff with void:vouchers
-- can now stop unused codes one by one or every code matching a filter; the
-- audit keeps who did it and when. Additive only.
-- ============================================================================

alter table voucher add column if not exists voided_at timestamptz;
alter table voucher add column if not exists voided_by varchar(120);

create index if not exists voucher_status_created_idx on voucher(status, created_at desc);

do $$
begin
    if not exists (select 1 from information_schema.columns
                   where table_name = 'voucher' and column_name = 'voided_at') then
        raise exception 'V35 postcondition failed: voucher.voided_at missing';
    end if;
end $$;
