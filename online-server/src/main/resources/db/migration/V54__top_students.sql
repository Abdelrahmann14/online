-- ============================================================================
-- V54__top_students.sql - the teacher's top students, on the landing page.
--
--   * top_student          : one student as staff wrote them: a name and a photo.
--                            Not an account: most of them left school already.
--   * top_student_photo    : the photo (bytes never ride along with the rows),
--                            re-encoded to a 512x512 JPEG before storing;
--                            photo_updated_at is the client's cache version.
--   * top_students_section : the switch that shows or hides the whole part.
-- Permission update:top:students -> SUPER_ADMIN and ADMIN.
-- ============================================================================

create table top_student (
    id               uuid        primary key,
    name             varchar(80) not null check (length(trim(name)) > 0),
    active           boolean     not null default true,
    photo_updated_at timestamptz not null default now(),
    created_at       timestamptz not null default now()
);

create table top_student_photo (
    student_id uuid  primary key references top_student(id) on delete cascade,
    image      bytea not null
);

create table top_students_section (
    id         boolean     primary key default true check (id),
    visible    boolean     not null default true,
    updated_by varchar(120),
    updated_at timestamptz not null default now()
);
insert into top_students_section default values;

alter table top_student enable row level security;
alter table top_student_photo enable row level security;
alter table top_students_section enable row level security;

insert into permission (code) values ('update:top:students') on conflict (code) do nothing;

insert into role_permission (role_id, permission_id)
select r.id, p.id from role r cross join permission p
where r.name in ('SUPER_ADMIN', 'ADMIN') and p.code = 'update:top:students'
on conflict do nothing;
