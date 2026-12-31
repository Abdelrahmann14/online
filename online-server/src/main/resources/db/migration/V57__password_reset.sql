-- ============================================================================
-- V57__password_reset.sql - a student who forgot the password sets a new one
-- with a code sent to the account's number on WhatsApp (owner, 2026-12-31).
-- "reset" keeps the account and the new password (hashed) in form until the
-- code is typed; like the others, the row lives half an hour at most.
-- ============================================================================

alter table phone_verification drop constraint phone_verification_purpose_check;
alter table phone_verification add constraint phone_verification_purpose_check
    check (purpose in ('signup', 'phone', 'reset'));

alter table phone_verification drop constraint phone_verification_owner_chk;
alter table phone_verification add constraint phone_verification_owner_chk
    check ((purpose in ('signup', 'reset') and form is not null) or (purpose = 'phone' and user_id is not null));
