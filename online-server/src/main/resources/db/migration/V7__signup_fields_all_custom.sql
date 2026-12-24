-- ============================================================================
-- V7__signup_fields_all_custom.sql - every non-core signup field is deletable.
--
-- Owner decision: parent phone, city and school are no longer fixed columns.
-- They become ordinary teacher fields like any other (edit type, delete, ...).
--   1. copy existing app_user.parent_phone / city / school values into
--      user_field_value under their signup_field rows (nothing is lost)
--   2. drop those three columns (+ the phone trigram index that used
--      parent_phone, rebuilt on phone alone) and signup_field.builtin
--   3. trigram index on answers so member search still finds a parent phone
--
-- Forward-only. Postcondition checks every old value was copied first.
-- ============================================================================

-- Fields may have been renamed but keep their key; recreate any missing row so
-- the copy always has a target.
insert into signup_field (field_key, label, type, required, enabled, sort_order) values
    ('parent_phone', 'رقم ولي الأمر', 'phone', true, true, 1),
    ('city',         'المدينة',       'text',  true, true, 2),
    ('school',       'المدرسة',       'text',  true, true, 3)
on conflict (field_key) do nothing;

insert into user_field_value (user_id, field_id, value)
select u.id, f.id, trim(u.parent_phone)
from app_user u join signup_field f on f.field_key = 'parent_phone'
where u.parent_phone is not null and trim(u.parent_phone) <> ''
on conflict (user_id, field_id) do nothing;

insert into user_field_value (user_id, field_id, value)
select u.id, f.id, trim(u.city)
from app_user u join signup_field f on f.field_key = 'city'
where u.city is not null and trim(u.city) <> ''
on conflict (user_id, field_id) do nothing;

insert into user_field_value (user_id, field_id, value)
select u.id, f.id, trim(u.school)
from app_user u join signup_field f on f.field_key = 'school'
where u.school is not null and trim(u.school) <> ''
on conflict (user_id, field_id) do nothing;

-- Postcondition BEFORE dropping anything: every non-empty old value copied.
do $$
declare
    col text;
    missing int;
begin
    foreach col in array array['parent_phone', 'city', 'school'] loop
        execute format(
            'select count(*) from app_user u
               join signup_field f on f.field_key = %L
              where u.%I is not null and trim(u.%I) <> ''''
                and not exists (select 1 from user_field_value v
                                where v.user_id = u.id and v.field_id = f.id)',
            col, col, col)
        into missing;
        if missing > 0 then
            raise exception 'V7: % value(s) of % not copied, aborting before drop', missing, col;
        end if;
    end loop;
end $$;

drop index if exists app_user_phone_trgm_idx;
alter table app_user drop column parent_phone;
alter table app_user drop column city;
alter table app_user drop column school;
drop function if exists app_user_phones_haystack(varchar, varchar);

create index if not exists app_user_phone_trgm_idx on app_user using gin (phone gin_trgm_ops);
create index if not exists user_field_value_value_trgm_idx on user_field_value using gin (value gin_trgm_ops);

alter table signup_field drop column builtin;

do $$
begin
    if exists (select 1 from information_schema.columns
               where table_name = 'app_user' and column_name in ('parent_phone', 'city', 'school')) then
        raise exception 'V7 postcondition failed: old app_user columns still present';
    end if;
    if exists (select 1 from information_schema.columns
               where table_name = 'signup_field' and column_name = 'builtin') then
        raise exception 'V7 postcondition failed: signup_field.builtin still present';
    end if;
end $$;
