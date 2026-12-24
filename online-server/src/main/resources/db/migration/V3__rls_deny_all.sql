-- ============================================================================
-- V3__rls_deny_all.sql - security lockdown: Row Level Security, deny-all.
--
-- Goal: when this schema lives on Supabase, the auto-exposed Data API (PostgREST)
-- connects as the `anon` / `authenticated` roles. Enabling RLS with NO policies
-- denies every row to any non-owner, non-superuser role, so the public Data API
-- returns nothing - all access must go through our Spring backend (JDBC), which
-- connects as the table owner / a superuser and therefore BYPASSES RLS.
--
-- We deliberately do NOT `force row level security`: the owner must keep full
-- access. Locally (Postgres superuser) nothing changes - the app keeps working.
-- The anon/authenticated REVOKEs are guarded so they are no-ops off Supabase.
--
-- Forward-only. Postcondition asserts RLS is on for all 24 core tables.
-- ============================================================================

-- Enable RLS on every core table (no policies => deny-all for non-owners).
do $$
declare
    t text;
    tables text[] := array[
        'grade','app_user','role','permission','user_role','role_permission',
        'user_permission','course','lecture','lecture_item','video','exam',
        'question','choice','material','offer','offer_lecture','voucher_batch',
        'voucher','enrollment','video_view','video_completion','quiz_attempt',
        'quiz_answer'];
begin
    foreach t in array tables loop
        execute format('alter table public.%I enable row level security', t);
    end loop;
end $$;

-- Belt-and-braces: strip any privileges the Supabase API roles may have been
-- granted by default. Guarded so it is a no-op on a plain local cluster.
do $$
begin
    if exists (select 1 from pg_roles where rolname = 'anon') then
        execute 'revoke all on all tables in schema public from anon';
        execute 'revoke all on all sequences in schema public from anon';
        execute 'revoke all on all functions in schema public from anon';
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
        execute 'revoke all on all tables in schema public from authenticated';
        execute 'revoke all on all sequences in schema public from authenticated';
        execute 'revoke all on all functions in schema public from authenticated';
    end if;
end $$;

-- Postcondition: RLS must be enabled on all 24 core tables.
do $$
begin
    if (select count(*) from pg_tables
        where schemaname = 'public' and rowsecurity
          and tablename in (
            'grade','app_user','role','permission','user_role','role_permission',
            'user_permission','course','lecture','lecture_item','video','exam',
            'question','choice','material','offer','offer_lecture','voucher_batch',
            'voucher','enrollment','video_view','video_completion','quiz_attempt',
            'quiz_answer')) <> 24 then
        raise exception 'V3 postcondition failed: RLS not enabled on all 24 core tables';
    end if;
end $$;
