-- ============================================================================
-- V36__revoked_token.sql - logout kills the token on the server.
--
-- Every token now carries a jti. Logging out stores that jti here until the
-- token would have expired anyway; a revoked jti grants nothing. Only the
-- device that logged out is signed out, the account's other devices stay in.
-- (Old tokens without a jti fall back to app_user.sessions_valid_after, V32.)
-- Rows past expires_at are deleted by a daily job. Additive only.
-- ============================================================================

create table if not exists revoked_token (
    jti        uuid primary key,
    user_id    uuid        not null references app_user(id) on delete cascade,
    revoked_at timestamptz not null default now(),
    expires_at timestamptz not null
);

create index if not exists revoked_token_expires_idx on revoked_token(expires_at);
create index if not exists revoked_token_user_idx on revoked_token(user_id);

alter table revoked_token enable row level security;
