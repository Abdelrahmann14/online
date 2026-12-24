-- ============================================================================
-- V9 - members: a short stable number per account + hard delete.
-- ============================================================================

-- ── Member number: 1, 2, 3... in signup order, never reused ────────────────
alter table app_user add column user_no bigint;

with n as (select id, row_number() over (order by created_at, id) as rn from app_user)
update app_user u set user_no = n.rn from n where n.id = u.id;

create sequence app_user_no_seq owned by app_user.user_no;
select setval('app_user_no_seq', coalesce((select max(user_no) from app_user), 0) + 1, false);

alter table app_user
    alter column user_no set default nextval('app_user_no_seq'),
    alter column user_no set not null;
alter table app_user add constraint app_user_no_uidx unique (user_no);

-- ── Deleting a member keeps the history rows that merely point at them ─────
alter table course drop constraint if exists course_creator_id_fkey;
alter table course add constraint course_creator_id_fkey
    foreign key (creator_id) references app_user(id) on delete set null;

alter table voucher drop constraint if exists voucher_redeemed_by_fkey;
alter table voucher add constraint voucher_redeemed_by_fkey
    foreign key (redeemed_by) references app_user(id) on delete set null;

-- ── Permission ──────────────────────────────────────────────────────────────
insert into permission (code) values ('delete:users') on conflict (code) do nothing;

insert into role_permission (role_id, permission_id)
select r.id, p.id from role r cross join permission p
where r.name in ('SUPER_ADMIN', 'ADMIN') and p.code = 'delete:users'
on conflict do nothing;
