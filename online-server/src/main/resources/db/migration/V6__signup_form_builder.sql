-- ============================================================================
-- V6__signup_form_builder.sql - teacher-configurable signup form.
--
-- The core account fields (name, email, password, phone, grade, gender) stay
-- hard-wired and always required. Everything else the teacher wants to collect
-- is a row in signup_field:
--   * builtin rows  map to existing app_user columns (parent_phone, city,
--                   school). Type is fixed; label/required/visibility editable.
--   * custom rows   are created by the teacher (any label + input type); the
--                   answers live in user_field_value.
--
-- New permissions: read:signup:fields, update:signup:fields (SUPER_ADMIN + ADMIN).
-- Forward-only, idempotent. RLS deny-all like every other table (see V3).
-- ============================================================================

create table if not exists signup_field (
    id          uuid primary key default gen_random_uuid(),
    field_key   varchar(40)  not null,
    label       varchar(120) not null,
    type        varchar(20)  not null check (type in (
                    'text','textarea','number','phone','email','date',
                    'select','radio','multiselect','checkbox')),
    placeholder varchar(190),
    help_text   varchar(300),
    -- Choices for select / radio / multiselect, as a JSON array of strings.
    options     text,
    -- text/textarea: length bounds. number: value bounds.
    min_value   integer,
    max_value   integer,
    required    boolean      not null default true,
    enabled     boolean      not null default true,
    builtin     boolean      not null default false,
    sort_order  integer      not null default 0,
    created_by  varchar(120),
    updated_by  varchar(120),
    created_at  timestamptz  not null default now(),
    updated_at  timestamptz  not null default now(),
    version     bigint       not null default 0,
    constraint signup_field_key_uidx unique (field_key)
);

create table if not exists user_field_value (
    user_id    uuid not null references app_user(id)     on delete cascade,
    field_id   uuid not null references signup_field(id) on delete cascade,
    -- Text as typed; multiselect = JSON array; checkbox = 'true'.
    value      text not null,
    updated_at timestamptz not null default now(),
    primary key (user_id, field_id)
);
create index if not exists user_field_value_field_idx on user_field_value (field_id);

-- Built-in optional columns, now teacher-controlled. Required by default
-- (owner: "every value we collect at signup is mandatory").
insert into signup_field (field_key, label, type, placeholder, help_text, required, enabled, builtin, sort_order) values
    ('parent_phone', 'رقم ولي الأمر', 'phone', '01xxxxxxxxx', null, true, true, true, 1),
    ('city',         'المدينة',       'text',  null,          null, true, true, true, 2),
    ('school',       'المدرسة',       'text',  null,          null, true, true, true, 3)
on conflict (field_key) do nothing;

insert into permission (code) values ('read:signup:fields'), ('update:signup:fields')
on conflict (code) do nothing;

insert into role_permission (role_id, permission_id)
select r.id, p.id from role r cross join permission p
where r.name in ('SUPER_ADMIN', 'ADMIN')
  and p.code in ('read:signup:fields', 'update:signup:fields')
on conflict do nothing;

alter table signup_field     enable row level security;
alter table user_field_value enable row level security;

do $$
begin
    if (select count(*) from signup_field where builtin) <> 3 then
        raise exception 'V6 postcondition failed: builtin signup fields missing';
    end if;
    if (select count(*) from role_permission rp
          join role r on r.id = rp.role_id
          join permission p on p.id = rp.permission_id
        where r.name in ('SUPER_ADMIN','ADMIN')
          and p.code in ('read:signup:fields','update:signup:fields')) <> 4 then
        raise exception 'V6 postcondition failed: signup field permissions not granted';
    end if;
end $$;
