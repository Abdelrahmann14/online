-- ============================================================================
-- V11__course_description_image.sql - course cards: description + cover image.
--
-- The cover lives in its own table (bytes never ride along with course rows).
-- Uploads are re-encoded server-side to a 1200x675 JPEG before storing.
-- course.image_updated_at is the client's cache-busting version (null = none).
-- ============================================================================

alter table course add column description text;
alter table course add column image_updated_at timestamptz;

create table course_image (
    course_id    uuid primary key references course(id) on delete cascade,
    image        bytea       not null,
    content_type text        not null,
    updated_at   timestamptz not null default now()
);

alter table course_image enable row level security;
