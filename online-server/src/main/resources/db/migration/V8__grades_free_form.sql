-- ============================================================================
-- V8__grades_free_form.sql - the super admin defines grades/stages freely.
--
-- Before: grade = fixed (level prep|secondary) x (year 1..3).
-- After : grade = any label the super admin writes + an optional free-text
--         stage it is grouped under (e.g. "المرحلة الثانوية"), order, active.
--   * stage is back-filled from the old level so nothing looks different
--   * level/year (and their checks + unique pair) are dropped
--   * labels are unique case-insensitively
--   * permissions create/update/delete:grades -> SUPER_ADMIN only
--
-- Forward-only, idempotent. Postcondition checks the new shape.
-- ============================================================================

alter table grade add column if not exists stage varchar(120);

do $$
begin
    if exists (select 1 from information_schema.columns where table_name = 'grade' and column_name = 'level') then
        update grade set stage = case level
                when 'prep' then 'المرحلة الإعدادية'
                when 'secondary' then 'المرحلة الثانوية'
                else null end
        where stage is null;
    end if;
end $$;

alter table grade drop constraint if exists grade_level_year_uidx;
alter table grade drop column if exists level;
alter table grade drop column if exists year;

update grade set label_ar = trim(label_ar);
create unique index if not exists grade_label_uidx on grade (lower(label_ar));

insert into permission (code) values ('create:grades'), ('update:grades'), ('delete:grades')
on conflict (code) do nothing;

insert into role_permission (role_id, permission_id)
select r.id, p.id from role r cross join permission p
where r.name = 'SUPER_ADMIN' and p.code in ('create:grades', 'update:grades', 'delete:grades')
on conflict do nothing;

do $$
begin
    if exists (select 1 from information_schema.columns
               where table_name = 'grade' and column_name in ('level', 'year')) then
        raise exception 'V8 postcondition failed: grade.level/year still present';
    end if;
    if (select count(*) from role_permission rp
          join role r on r.id = rp.role_id join permission p on p.id = rp.permission_id
        where r.name = 'SUPER_ADMIN' and p.code in ('create:grades','update:grades','delete:grades')) <> 3 then
        raise exception 'V8 postcondition failed: grade permissions not granted';
    end if;
end $$;
