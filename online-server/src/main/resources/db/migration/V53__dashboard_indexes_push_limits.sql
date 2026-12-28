-- ============================================================================
-- V53__dashboard_indexes_push_limits.sql - the statistics page with much more
-- data, and limits on what a device may register.
--
-- Measured on a copy with 5,000 students and 600,000 video views: the busiest
-- counts read whole tables. Views get an index that answers them by itself
-- (when, who, which video); codes and questions get one by date, which they
-- never had.
--
-- push_subscription: anyone signed in sends its values. The address sits in a
-- unique index, which refuses entries over about 2.7 KB with a server error;
-- real addresses are well under 1 KB. The server checks the same limits first.
-- ============================================================================

create index if not exists video_view_when_idx on video_view (viewed_at) include (user_id, video_item_id);
drop index if exists video_view_viewed_at_idx;

create index if not exists voucher_redeemed_at_idx on voucher (redeemed_at) where redeemed_at is not null;

create index if not exists video_comment_asked_at_idx on video_comment (created_at) where not from_staff;

-- A row over the limits never came from a browser.
delete from push_subscription
 where octet_length(endpoint) > 2000 or octet_length(p256dh) > 100 or octet_length(auth) > 40;
alter table push_subscription drop constraint if exists push_subscription_size_chk;
alter table push_subscription add constraint push_subscription_size_chk
    check (octet_length(endpoint) <= 2000 and octet_length(p256dh) <= 100 and octet_length(auth) <= 40);
