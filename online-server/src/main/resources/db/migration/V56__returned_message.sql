-- ============================================================================
-- V56__returned_message.sql - a signup request sent back to be corrected is
-- told on WhatsApp too (owner, 2026-12-31), as an approved one already is.
-- ============================================================================

alter table whatsapp_message drop constraint whatsapp_message_kind_check;
alter table whatsapp_message add constraint whatsapp_message_kind_check
    check (kind in ('code', 'approved', 'returned'));
