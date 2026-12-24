-- ============================================================================
-- V19__offer_image.sql - offer cards get a cover picture, like courses.
--
-- The cover lives in its own table (bytes never ride along with offer rows).
-- Uploads are re-encoded server-side to a 1200x900 JPEG before storing.
-- offer.image_updated_at is the client's cache-busting version (null = none).
-- ============================================================================

alter table offer add column image_updated_at timestamptz;

create table offer_image (
    offer_id     uuid primary key references offer(id) on delete cascade,
    image        bytea       not null,
    content_type text        not null,
    updated_at   timestamptz not null default now()
);

alter table offer_image enable row level security;
