-- ============================================================================
-- V55__centers_schedule.sql - where and when the teacher teaches in person,
-- on the landing page.
--
--   * center       : a place: name, address, Google Maps link, in staff's order.
--   * center_photo : its photo, optional (bytes never ride along with the rows),
--                    re-encoded to a 1200x900 JPEG before storing;
--                    photo_updated_at is the client's cache version (null = none).
--   * center_time  : one group's weekly time in a center. `days` has one bit per
--                    day, Saturday = 1, Sunday = 2 ... Friday = 64. Times are
--                    minutes after midnight on Cairo's clock, so no time zone
--                    ever moves them.
-- Permissions update:centers and update:schedule -> SUPER_ADMIN and ADMIN.
-- ============================================================================

create table center (
    id               uuid          primary key,
    name             varchar(80)   not null check (length(trim(name)) > 0),
    address          varchar(200)  not null check (length(trim(address)) > 0),
    map_url          varchar(2000) not null check (map_url like 'https://%'),
    sort_order       int           not null,
    active           boolean       not null default true,
    photo_updated_at timestamptz,
    created_at       timestamptz   not null default now()
);

create table center_photo (
    center_id uuid  primary key references center(id) on delete cascade,
    image     bytea not null
);

create table center_time (
    id           uuid        primary key,
    center_id    uuid        not null references center(id),
    grade_id     uuid        not null references grade(id),
    days         smallint    not null check (days between 1 and 127),
    start_minute smallint    not null check (start_minute between 0 and 1439),
    end_minute   smallint    not null check (end_minute between 1 and 1440),
    note         varchar(60),
    created_at   timestamptz not null default now(),
    check (end_minute > start_minute)
);
create index idx_center_time_center on center_time(center_id);
create index idx_center_time_grade on center_time(grade_id);

alter table center enable row level security;
alter table center_photo enable row level security;
alter table center_time enable row level security;

insert into permission (code) values ('update:centers'), ('update:schedule') on conflict (code) do nothing;

insert into role_permission (role_id, permission_id)
select r.id, p.id from role r cross join permission p
where r.name in ('SUPER_ADMIN', 'ADMIN') and p.code in ('update:centers', 'update:schedule')
on conflict do nothing;
