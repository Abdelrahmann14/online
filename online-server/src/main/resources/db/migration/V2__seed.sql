-- ============================================================================
-- V2__seed.sql - reference data: roles, permissions, grades.
-- The SUPER_ADMIN user (and its password) is ensured at startup by SeedRunner
-- from SEED_ADMIN_* env vars, so no password hash is ever committed here.
-- Idempotent: re-running matches nothing new.
-- ============================================================================

-- ── Roles ───────────────────────────────────────────────────────────────────
insert into role (name) values
    ('SUPER_ADMIN'), ('ADMIN'), ('ASSISTANT'), ('STUDENT')
on conflict (name) do nothing;

-- ── Permissions (action:resource[:sub]) ─────────────────────────────────────
insert into permission (code) values
    ('read:dashboard'),
    ('read:users'), ('create:users'), ('update:users'), ('activate:users'),
    ('associate:users:roles'), ('associate:users:permissions'),
    ('read:roles'), ('create:roles'), ('update:roles'), ('delete:roles'),
    ('read:permissions'), ('associate:roles:permissions'),
    ('read:courses'), ('create:courses'), ('update:courses'), ('delete:courses'),
    ('create:course:lectures'), ('update:course:lectures'), ('delete:course:lectures'),
    ('read:lecture:items'), ('create:lecture:items'), ('update:lecture:items'),
    ('delete:lecture:items'), ('reorder:lecture:items'),
    ('create:lecture:materials'), ('delete:lecture:materials'),
    ('read:exams'), ('create:exam:questions'), ('update:exam:questions'),
    ('delete:exam:questions'),
    ('read:offers'), ('create:offers'), ('update:offers'), ('delete:offers'),
    ('read:vouchers'), ('create:vouchers'), ('void:vouchers'),
    ('read:enrollments'), ('create:enrollments'), ('revoke:enrollments')
on conflict (code) do nothing;

-- ── Grants ──────────────────────────────────────────────────────────────────
-- SUPER_ADMIN: everything.
insert into role_permission (role_id, permission_id)
select r.id, p.id from role r cross join permission p
where r.name = 'SUPER_ADMIN'
on conflict do nothing;

-- ADMIN: everything except role/permission administration (reserved to super).
insert into role_permission (role_id, permission_id)
select r.id, p.id from role r cross join permission p
where r.name = 'ADMIN'
  and p.code not in ('create:roles','update:roles','delete:roles',
                     'associate:roles:permissions','associate:users:permissions')
on conflict do nothing;

-- ASSISTANT: read-heavy plus voucher/enrollment operations (helps the teacher).
insert into role_permission (role_id, permission_id)
select r.id, p.id from role r cross join permission p
where r.name = 'ASSISTANT'
  and p.code in ('read:dashboard','read:users','read:courses','read:lecture:items',
                 'read:exams','read:offers','read:vouchers','create:vouchers',
                 'read:enrollments','create:enrollments')
on conflict do nothing;

-- STUDENT: no admin permissions (student access is enrollment-based).

-- ── Grades (compound level + year) ──────────────────────────────────────────
-- OPEN Q (plan §19.1): confirm the exact set. Seeded prep 1-3 + secondary 1-3,
-- all active; admin can deactivate any that should not show on the homepage.
insert into grade (label_ar, level, year, sort_order, active) values
    ('الصف الأول الإعدادي',  'prep',      1, 1, true),
    ('الصف الثاني الإعدادي', 'prep',      2, 2, true),
    ('الصف الثالث الإعدادي', 'prep',      3, 3, true),
    ('الصف الأول الثانوي',   'secondary', 1, 4, true),
    ('الصف الثاني الثانوي',  'secondary', 2, 5, true),
    ('الصف الثالث الثانوي',  'secondary', 3, 6, true)
on conflict (level, year) do nothing;
