-- ============================================================================
-- ops/least-priv-role.sql  (PROD TEMPLATE - not applied locally, not deployed)
--
-- The app runtime should NOT connect as the schema owner / a superuser. This
-- creates a dedicated login role with only DML on the app tables.
--
-- KEY interaction with V3 RLS deny-all: the runtime role must BYPASS RLS (the
-- deny-all policies exist only to block Supabase's public Data API roles, anon /
-- authenticated). So the app role gets BYPASSRLS; anon/authenticated do NOT and
-- stay locked out. DDL / Flyway migrations keep running as the owner (postgres).
--
-- Run this once, as `postgres` (owner/superuser), in the Supabase SQL editor.
-- Replace the password. Then point the app's DB_USER/DB_PASSWORD at this role,
-- and set SPRING_FLYWAY_USER / SPRING_FLYWAY_PASSWORD to the owner's: the app
-- runs the migrations itself at startup, and this role may not change tables.
-- ============================================================================

do $$
begin
    if not exists (select 1 from pg_roles where rolname = 'online_app') then
        create role online_app login password 'REPLACE_WITH_STRONG_SECRET';
    end if;
end $$;

-- Only reach the app schema, no create rights in it (before PostgreSQL 15
-- everyone may create in "public" unless told otherwise).
revoke create on schema public from public;
grant usage on schema public to online_app;

-- DML only - no DDL, no ownership, no TRUNCATE/DROP.
grant select, insert, update, delete on all tables in schema public to online_app;
grant usage, select on all sequences in schema public to online_app;

-- The record of applied migrations is the owner's: the app only reads it. RLS on
-- it here and not in a migration, which would wait for Flyway's own lock on it.
revoke insert, update, delete on public.flyway_schema_history from online_app;
alter table public.flyway_schema_history enable row level security;

-- Tables/sequences created by future migrations inherit the same grants.
alter default privileges in schema public
    grant select, insert, update, delete on tables to online_app;
alter default privileges in schema public
    grant usage, select on sequences to online_app;

-- The app owns no rows via RLS policies; it must bypass RLS to work. anon /
-- authenticated are left WITHOUT bypass, so V3 deny-all still blocks the Data API.
alter role online_app bypassrls;

-- Sanity: never let it create databases/roles or inherit superuser.
alter role online_app nosuperuser nocreatedb nocreaterole;
