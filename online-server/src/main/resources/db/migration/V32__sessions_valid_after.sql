-- ============================================================================
-- V32__sessions_valid_after.sql - sign other devices out on a password change.
--
-- Tokens last until logout (years), so a stolen token stayed valid after the
-- owner changed the password or staff reset it. app_user.sessions_valid_after
-- is moved to "now" on every password change; a token whose issue time (iat,
-- whole seconds) is before it is refused (PermissionService). The device that
-- changed its own password gets a fresh token in the same response.
--
-- null = every token of the account is valid (all existing rows).
-- Forward-only, idempotent. Postcondition asserts the column exists.
-- ============================================================================

alter table app_user add column if not exists sessions_valid_after timestamptz;

do $$
begin
    if not exists (select 1 from information_schema.columns
                   where table_name = 'app_user' and column_name = 'sessions_valid_after') then
        raise exception 'V32 postcondition failed: app_user.sessions_valid_after missing';
    end if;
end $$;
