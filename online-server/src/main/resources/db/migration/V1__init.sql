-- ============================================================================
-- V1__init.sql - initial schema for `online` (single-teacher exam-prep).
--
-- Conventions (from Center):
--   * uuid PKs via gen_random_uuid()
--   * timestamptz everywhere; created_at / updated_at
--   * status/type as varchar + CHECK, never native enum (widening a set is a
--     cheap constraint swap, not a locking ALTER TYPE)
--   * snake_case; index <t>_<cols>_idx, unique _uidx, FK _fk
--   * version column for @Version optimistic locking on edited rows
--   * app-side audit columns created_by / updated_by
--   * NO admin_id / tenant column anywhere (single-tenant by design)
--
-- Forward-only. Postconditions asserted at the end so an `if not exists` that
-- matched nothing cannot leave the DB green-but-wrong.
-- ============================================================================

create extension if not exists pgcrypto;   -- gen_random_uuid (core on PG13+, harmless here)
create extension if not exists pg_trgm;     -- infix LIKE member search, index-served

-- ── Identity & RBAC ─────────────────────────────────────────────────────────

create table grade (
    id          uuid primary key default gen_random_uuid(),
    label_ar    varchar(120) not null,
    level       varchar(20)  not null check (level in ('prep','secondary')),
    year        int          not null check (year between 1 and 3),
    sort_order  int          not null default 0,
    active      boolean      not null default true,
    created_at  timestamptz  not null default now(),
    updated_at  timestamptz  not null default now(),
    constraint grade_level_year_uidx unique (level, year)
);

create table app_user (
    id            uuid primary key default gen_random_uuid(),
    first_name    varchar(120) not null,
    second_name   varchar(120) not null,
    email         varchar(190) not null,
    phone         varchar(30),
    parent_phone  varchar(30),
    city          varchar(120),
    school        varchar(190),
    gender        varchar(10)  check (gender in ('male','female')),
    grade_id      uuid         references grade(id),
    status        varchar(20)  not null default 'active' check (status in ('active','inactive')),
    password_hash varchar(100),
    created_by    varchar(120),
    updated_by    varchar(120),
    created_at    timestamptz  not null default now(),
    updated_at    timestamptz  not null default now(),
    version       bigint       not null default 0,
    constraint app_user_email_uidx unique (email)
);

create table role (
    id          uuid primary key default gen_random_uuid(),
    name        varchar(60) not null,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now(),
    constraint role_name_uidx unique (name)
);

create table permission (
    id    uuid primary key default gen_random_uuid(),
    code  varchar(120) not null,
    constraint permission_code_uidx unique (code)
);

create table user_role (
    user_id uuid not null references app_user(id) on delete cascade,
    role_id uuid not null references role(id)     on delete cascade,
    primary key (user_id, role_id)
);

create table role_permission (
    role_id       uuid not null references role(id)       on delete cascade,
    permission_id uuid not null references permission(id) on delete cascade,
    primary key (role_id, permission_id)
);

create table user_permission (
    user_id       uuid not null references app_user(id)   on delete cascade,
    permission_id uuid not null references permission(id) on delete cascade,
    primary key (user_id, permission_id)
);

-- ── Catalog ─────────────────────────────────────────────────────────────────

create table course (
    id          uuid primary key default gen_random_uuid(),
    name        varchar(190) not null,
    grade_id    uuid         not null references grade(id),
    status      varchar(20)  not null default 'active' check (status in ('active','inactive')),
    type        varchar(20)  not null default 'online' check (type in ('online','center')),
    creator_id  uuid         references app_user(id),
    created_by  varchar(120),
    updated_by  varchar(120),
    created_at  timestamptz  not null default now(),
    updated_at  timestamptz  not null default now(),
    version     bigint       not null default 0
);

create table lecture (
    id          uuid primary key default gen_random_uuid(),
    course_id   uuid          not null references course(id) on delete cascade,
    name        varchar(190)  not null,
    price       numeric(10,2) not null default 0,
    status      varchar(20)   not null default 'active' check (status in ('active','inactive')),
    created_by  varchar(120),
    updated_by  varchar(120),
    created_at  timestamptz   not null default now(),
    updated_at  timestamptz   not null default now(),
    version     bigint        not null default 0
);

create table lecture_item (
    id          uuid primary key default gen_random_uuid(),
    lecture_id  uuid        not null references lecture(id) on delete cascade,
    type        varchar(20) not null check (type in ('video','exam')),
    sort_order  int         not null default 0,
    created_at  timestamptz not null default now()
);

create table video (
    lecture_item_id uuid primary key references lecture_item(id) on delete cascade,
    title            varchar(190) not null,
    description      text,
    provider         varchar(20)  not null default 'youtube' check (provider in ('youtube')),
    external_ref     varchar(120) not null,          -- YouTube videoId
    duration_seconds int,
    max_views        int,                            -- NULL = unlimited
    created_by       varchar(120),
    updated_by       varchar(120),
    created_at       timestamptz  not null default now(),
    updated_at       timestamptz  not null default now(),
    version          bigint       not null default 0
);

create table exam (
    lecture_item_id uuid primary key references lecture_item(id) on delete cascade,
    name            varchar(190) not null,
    duration_minutes int         not null default 0,
    pass_percentage  int         not null default 50 check (pass_percentage between 0 and 100),
    max_attempts     int,                            -- NULL = unlimited
    created_by       varchar(120),
    updated_by       varchar(120),
    created_at       timestamptz not null default now(),
    updated_at       timestamptz not null default now(),
    version          bigint      not null default 0
);

create table question (
    id           uuid primary key default gen_random_uuid(),
    exam_item_id uuid        not null references lecture_item(id) on delete cascade,
    text         text        not null,
    sort_order   int         not null default 0,
    created_at   timestamptz not null default now(),
    version      bigint      not null default 0
);

create table choice (
    id          uuid primary key default gen_random_uuid(),
    question_id uuid        not null references question(id) on delete cascade,
    text        text        not null,
    is_correct  boolean     not null default false,
    sort_order  int         not null default 0
);

create table material (
    id          uuid primary key default gen_random_uuid(),
    lecture_id  uuid         not null references lecture(id) on delete cascade,
    title       varchar(190) not null,
    file_type   varchar(60),
    description text,
    storage_key varchar(400) not null,               -- Supabase Storage object key
    sort_order  int          not null default 0,
    created_by  varchar(120),
    updated_by  varchar(120),
    created_at  timestamptz  not null default now(),
    updated_at  timestamptz  not null default now()
);

-- ── Commerce & access ───────────────────────────────────────────────────────

create table offer (
    id          uuid primary key default gen_random_uuid(),
    name        varchar(190)  not null,
    brief       text,
    grade_id    uuid          not null references grade(id),
    price       numeric(10,2) not null default 0,
    discount    numeric(10,2),
    slug        varchar(190)  not null,
    status      varchar(20)   not null default 'active' check (status in ('active','inactive')),
    created_by  varchar(120),
    updated_by  varchar(120),
    created_at  timestamptz   not null default now(),
    updated_at  timestamptz   not null default now(),
    version     bigint        not null default 0,
    constraint offer_slug_uidx unique (slug)
);

create table offer_lecture (
    offer_id   uuid not null references offer(id)   on delete cascade,
    lecture_id uuid not null references lecture(id) on delete cascade,
    primary key (offer_id, lecture_id)
);

create table voucher_batch (
    id          uuid primary key default gen_random_uuid(),
    target_type varchar(20) not null check (target_type in ('lecture','offer')),
    lecture_id  uuid references lecture(id),
    offer_id    uuid references offer(id),
    grade_id    uuid references grade(id),
    amount      int         not null check (amount > 0),
    created_by  varchar(120),
    created_at  timestamptz not null default now()
);

create table voucher (
    id          uuid primary key default gen_random_uuid(),
    code        varchar(40) not null,
    target_type varchar(20) not null check (target_type in ('lecture','offer')),
    lecture_id  uuid references lecture(id),
    offer_id    uuid references offer(id),
    grade_id    uuid references grade(id),
    batch_id    uuid references voucher_batch(id),
    status      varchar(20) not null default 'unused' check (status in ('unused','used','void')),
    redeemed_by uuid references app_user(id),
    redeemed_at timestamptz,
    created_by  varchar(120),
    created_at  timestamptz not null default now(),
    constraint voucher_code_uidx unique (code),
    -- Exactly the target matching target_type is set.
    constraint voucher_target_ck check (
        (target_type = 'lecture' and lecture_id is not null and offer_id is null) or
        (target_type = 'offer'   and offer_id   is not null and lecture_id is null)
    )
);

create table enrollment (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid        not null references app_user(id) on delete cascade,
    lecture_id  uuid        not null references lecture(id)  on delete cascade,
    source      varchar(20) not null check (source in ('voucher','offer','manual')),
    voucher_id  uuid references voucher(id),
    status      varchar(20) not null default 'active' check (status in ('active','revoked')),
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now(),
    constraint enrollment_user_lecture_uidx unique (user_id, lecture_id)
);

-- ── Learning progress (hot tables) ──────────────────────────────────────────

create table video_view (
    id            uuid primary key default gen_random_uuid(),
    user_id       uuid        not null references app_user(id)    on delete cascade,
    video_item_id uuid        not null references lecture_item(id) on delete cascade,
    viewed_at     timestamptz not null default now()
) with (fillfactor = 90);

create table video_completion (
    user_id       uuid        not null references app_user(id)     on delete cascade,
    video_item_id uuid        not null references lecture_item(id) on delete cascade,
    completed_at  timestamptz not null default now(),
    primary key (user_id, video_item_id)
);

create table quiz_attempt (
    id           uuid primary key default gen_random_uuid(),
    user_id      uuid          not null references app_user(id)     on delete cascade,
    exam_item_id uuid          not null references lecture_item(id) on delete cascade,
    attempt_no   int           not null,
    status       varchar(20)   not null check (status in ('in_progress','submitted','expired')),
    started_at   timestamptz   not null default now(),
    submitted_at timestamptz,
    score_pct    numeric(5,2),
    passed       boolean,
    constraint quiz_attempt_uidx unique (user_id, exam_item_id, attempt_no)
) with (fillfactor = 90);

create table quiz_answer (
    id          uuid primary key default gen_random_uuid(),
    attempt_id  uuid not null references quiz_attempt(id) on delete cascade,
    question_id uuid not null references question(id)     on delete cascade,
    choice_id   uuid references choice(id),
    constraint quiz_answer_uidx unique (attempt_id, question_id)
);

-- ── Indexes: FK-covering (Postgres does not auto-index the child side) ───────

create index app_user_grade_id_idx        on app_user(grade_id);
create index course_grade_id_idx          on course(grade_id);
create index course_creator_id_idx        on course(creator_id);
create index lecture_course_id_idx        on lecture(course_id);
create index lecture_item_lecture_id_idx  on lecture_item(lecture_id);
create index question_exam_item_id_idx    on question(exam_item_id);
create index choice_question_id_idx       on choice(question_id);
create index material_lecture_id_idx      on material(lecture_id);
create index offer_grade_id_idx           on offer(grade_id);
create index offer_lecture_lecture_id_idx on offer_lecture(lecture_id);
create index voucher_lecture_id_idx       on voucher(lecture_id);
create index voucher_offer_id_idx         on voucher(offer_id);
create index voucher_grade_id_idx         on voucher(grade_id);
create index voucher_batch_id_idx         on voucher(batch_id);
create index voucher_redeemed_by_idx      on voucher(redeemed_by);
create index enrollment_user_id_idx       on enrollment(user_id);
create index enrollment_lecture_id_idx    on enrollment(lecture_id);
create index enrollment_voucher_id_idx    on enrollment(voucher_id);
create index video_view_user_video_idx    on video_view(user_id, video_item_id);
create index quiz_attempt_user_exam_idx   on quiz_attempt(user_id, exam_item_id);
create index quiz_answer_attempt_id_idx   on quiz_answer(attempt_id);
create index quiz_answer_question_id_idx  on quiz_answer(question_id);

-- Ordering matches list queries (sort by created_at desc within a parent).
create index lecture_course_created_idx on lecture(course_id, created_at desc);

-- Partial indexes for hot subsets.
create index voucher_code_unused_idx      on voucher(code)       where status = 'unused';
create index enrollment_active_lecture_idx on enrollment(lecture_id) where status = 'active';

-- Member search: trigram GIN over a name haystack + phone haystack.
create index app_user_name_trgm_idx on app_user
    using gin ((lower(coalesce(first_name,'') || ' ' || coalesce(second_name,''))) gin_trgm_ops);

-- IMMUTABLE phone haystack so an infix LIKE on either phone is index-served.
create or replace function app_user_phones_haystack(p1 varchar, p2 varchar)
    returns text language sql immutable as
$$ select coalesce(p1,'') || ' ' || coalesce(p2,'') $$;

create index app_user_phone_trgm_idx on app_user
    using gin (app_user_phones_haystack(phone, parent_phone) gin_trgm_ops);

-- ── Postconditions: assert the schema is actually here ──────────────────────
do $$
begin
    if (select count(*) from information_schema.tables
        where table_schema = 'public'
          and table_name in (
            'grade','app_user','role','permission','user_role','role_permission',
            'user_permission','course','lecture','lecture_item','video','exam',
            'question','choice','material','offer','offer_lecture','voucher_batch',
            'voucher','enrollment','video_view','video_completion','quiz_attempt',
            'quiz_answer')) <> 24 then
        raise exception 'V1 postcondition failed: expected 24 core tables';
    end if;
end $$;
