-- Birthday gifts. In the gift season (1 Aug → 31 May) a student whose birthday
-- comes round gets a gift box on the platform holding a free-lecture code for
-- their grade (an ordinary grade voucher, created when the box is opened).
--
-- One row per student per season, created when the box is opened:
--   season     = the year the season starts (1 Aug of that year)
--   birthday   = the birthday date it was given for
--   voucher_id = the code inside the box
-- The birth date itself is the «تاريخ الميلاد» signup-form answer
-- (user_field_value); nothing about it is copied here.

create table birthday_gift (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid not null references app_user(id) on delete cascade,
    season      smallint not null,
    birthday    date not null,
    voucher_id  uuid not null references voucher(id),
    opened_at   timestamptz not null default now(),
    constraint birthday_gift_once_per_season unique (user_id, season)
);
create index birthday_gift_voucher_id_idx on birthday_gift(voucher_id);

alter table birthday_gift enable row level security;
