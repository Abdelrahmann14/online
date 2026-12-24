-- ============================================================================
-- V10__user_avatar.sql - profile pictures.
--
-- The image lives in its own table so ordinary user queries never load bytes.
-- Uploads are decoded and re-encoded server-side (256px JPEG), so only clean
-- pixels are ever stored - never the uploaded file itself.
-- app_user.avatar_updated_at doubles as the cache-busting version the client
-- sees (null = no picture).
-- ============================================================================

alter table app_user add column avatar_updated_at timestamptz;

create table user_avatar (
    user_id      uuid primary key references app_user(id) on delete cascade,
    image        bytea       not null,
    content_type text        not null,
    updated_at   timestamptz not null default now()
);

alter table user_avatar enable row level security;
