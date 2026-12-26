-- ============================================================================
-- V40__whatsapp_signup_review.sql - WhatsApp checks and review of new accounts.
--
--   * signup_settings     : the two switches staff turn on and off.
--       verify_whatsapp  - student's and parent's numbers must be on WhatsApp,
--                          and the student types a code sent to their number.
--                          Off until a number is linked.
--       review_requests  - a new account waits for staff before it can sign in.
--   * app_user.status     : + pending (waiting) and rejected.
--   * signup_request      : staff's decision on each account that waited.
--   * phone_verification  : a code on its way. For a signup it also holds the
--                          form (password already hashed) until the code is
--                          typed: nothing is created before that. Rows live
--                          half an hour at most.
--   * whatsapp_message    : what was sent or waits to be sent. A code's text is
--                          never stored.
-- Permissions -> SUPER_ADMIN and ADMIN.
-- ============================================================================

create table signup_settings (
    id              boolean     primary key default true check (id),
    verify_whatsapp boolean     not null default false,
    review_requests boolean     not null default true,
    updated_by      varchar(120),
    updated_at      timestamptz not null default now()
);
insert into signup_settings default values;

alter table app_user drop constraint app_user_status_check;
alter table app_user add constraint app_user_status_check
    check (status in ('active', 'inactive', 'pending', 'rejected'));
alter table app_user add column phone_verified_at timestamptz;

create table signup_request (
    user_id    uuid        primary key references app_user(id) on delete cascade,
    created_at timestamptz not null default now(),
    decision   varchar(10) check (decision in ('approved', 'rejected')),
    reason     varchar(300),
    decided_by uuid        references app_user(id) on delete set null,
    decided_at timestamptz,
    constraint signup_request_decided_chk check ((decision is null) = (decided_at is null))
);
create index signup_request_waiting_idx on signup_request (created_at) where decision is null;
create index signup_request_decided_idx on signup_request (decision, decided_at desc) where decision is not null;
create index signup_request_decided_by_idx on signup_request (decided_by);

create table phone_verification (
    id           uuid        primary key,
    purpose      varchar(10) not null check (purpose in ('signup', 'phone')),
    user_id      uuid        references app_user(id) on delete cascade,
    phone        varchar(20) not null,
    form         text,
    code_hash    varchar(64) not null,
    code_sent_at timestamptz not null,
    attempts     int         not null default 0,
    sends        int         not null default 1,
    created_at   timestamptz not null default now(),
    constraint phone_verification_owner_chk
        check ((purpose = 'signup' and form is not null) or (purpose = 'phone' and user_id is not null))
);
create index phone_verification_created_idx on phone_verification (created_at);
create index phone_verification_user_idx on phone_verification (user_id);

create table whatsapp_message (
    id          uuid        primary key,
    user_id     uuid        references app_user(id) on delete cascade,
    phone       varchar(20) not null,
    kind        varchar(20) not null check (kind in ('code', 'approved')),
    body        text,
    status      varchar(10) not null check (status in ('queued', 'sent', 'failed')),
    error       varchar(40),
    attempts    int         not null default 0,
    next_try_at timestamptz not null default now(),
    created_at  timestamptz not null default now(),
    sent_at     timestamptz
);
create index whatsapp_message_queue_idx on whatsapp_message (next_try_at) where status = 'queued';
create index whatsapp_message_codes_idx on whatsapp_message (phone, created_at) where kind = 'code';
create index whatsapp_message_user_idx on whatsapp_message (user_id, kind, created_at desc);

alter table signup_settings    enable row level security;
alter table signup_request     enable row level security;
alter table phone_verification enable row level security;
alter table whatsapp_message   enable row level security;

insert into permission (code) values
    ('read:signup:requests'), ('approve:signup:requests'), ('update:signup:settings'), ('update:whatsapp')
on conflict (code) do nothing;

insert into role_permission (role_id, permission_id)
select r.id, p.id from role r cross join permission p
where r.name in ('SUPER_ADMIN', 'ADMIN')
  and p.code in ('read:signup:requests', 'approve:signup:requests', 'update:signup:settings', 'update:whatsapp')
on conflict do nothing;
