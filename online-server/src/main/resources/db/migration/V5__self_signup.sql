-- ============================================================================
-- V5__self_signup.sql - student self-registration.
--
--   * app_user.signup_source : who created the account. 'admin' for every
--     existing row (all were created by staff), 'self' for the public signup.
--   * Case-insensitive email uniqueness. The old constraint compared exact
--     bytes, so "Ali@x.com" and "ali@x.com" could both exist. Existing emails
--     are lowercased first; the index fails loudly if that exposes duplicates
--     (those need a human decision, not a silent merge).
--   * Phone lookups for the admin "who registered with this number" search.
--
-- Forward-only, idempotent. Postcondition asserts the column + indexes exist.
-- ============================================================================

alter table app_user
    add column if not exists signup_source varchar(10) not null default 'admin';

do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'app_user_signup_source_chk') then
        alter table app_user
            add constraint app_user_signup_source_chk check (signup_source in ('admin', 'self'));
    end if;
end $$;

update app_user set email = lower(trim(email)) where email <> lower(trim(email));

create unique index if not exists app_user_email_lower_uidx on app_user (lower(email));
create index if not exists app_user_phone_idx on app_user (phone) where phone is not null;
create index if not exists app_user_signup_source_created_idx on app_user (signup_source, created_at desc);

do $$
begin
    if not exists (select 1 from information_schema.columns
                   where table_name = 'app_user' and column_name = 'signup_source') then
        raise exception 'V5 postcondition failed: signup_source missing';
    end if;
    if (select count(*) from pg_indexes
        where schemaname = 'public'
          and indexname in ('app_user_email_lower_uidx', 'app_user_phone_idx',
                            'app_user_signup_source_created_idx')) <> 3 then
        raise exception 'V5 postcondition failed: signup indexes missing';
    end if;
end $$;
