-- ============================================================================
-- V39__team_member.sql - the teacher's team, shown on the landing page.
--
-- Staff add each person from the dashboard: photo, name, job, a few words.
-- The photo lives in its own table (bytes never ride along with the rows) and
-- is re-encoded to a 720x900 JPEG before storing; photo_updated_at is the
-- client's cache-busting version (null = no photo yet, not shown publicly).
-- Permissions create/update/delete:team -> SUPER_ADMIN and ADMIN.
-- ============================================================================

create table team_member (
    id               uuid primary key,
    name             varchar(80)  not null,
    job              varchar(60),
    bio              varchar(400) not null,
    sort_order       int          not null,
    active           boolean      not null default true,
    photo_updated_at timestamptz,
    created_at       timestamptz  not null default now()
);

create table team_photo (
    member_id    uuid primary key references team_member(id) on delete cascade,
    image        bytea       not null,
    content_type text        not null
);

alter table team_member enable row level security;
alter table team_photo enable row level security;

insert into permission (code) values ('create:team'), ('update:team'), ('delete:team')
on conflict (code) do nothing;

insert into role_permission (role_id, permission_id)
select r.id, p.id from role r cross join permission p
where r.name in ('SUPER_ADMIN', 'ADMIN') and p.code in ('create:team', 'update:team', 'delete:team')
on conflict do nothing;
