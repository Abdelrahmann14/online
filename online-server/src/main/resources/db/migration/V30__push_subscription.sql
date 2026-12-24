-- ============================================================================
-- V30__push_subscription.sql - device notifications (Web Push).
--
-- Every browser or installed app that agreed to show notifications leaves its
-- Web Push address here, and what the platform's bells announce reaches that
-- phone or laptop too, even while the platform is closed:
--   students - the teacher's replies, and anything new in their grade;
--   staff    - new student questions on videos (read:comments).
-- ============================================================================

create table push_subscription (
    id              uuid        primary key default gen_random_uuid(),
    user_id         uuid        not null references app_user(id) on delete cascade,
    -- The push service's address for this one browser. Unique: a browser that
    -- signs in as somebody else moves its address to the new account, so the
    -- previous account's notices stop arriving on a device it left.
    endpoint        text        not null unique,
    -- The browser's encryption key and secret (RFC 8291). Every message is
    -- encrypted to them, so the push service carries it without reading it.
    p256dh          text        not null,
    auth            text        not null,
    -- The bell's «جديد» notices are pushed once each: everything up to here
    -- was already sent to (or predates) this device.
    notices_until   timestamptz not null default now(),
    created_at      timestamptz not null default now(),
    -- Refreshed each time the app reports the address again, so the oldest
    -- addresses of an account are the ones dropped when it has too many.
    last_seen_at    timestamptz not null default now()
);
create index push_subscription_user_idx on push_subscription (user_id);

alter table push_subscription enable row level security;
