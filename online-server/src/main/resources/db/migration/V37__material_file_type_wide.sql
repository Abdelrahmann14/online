-- ============================================================================
-- V37__material_file_type_wide.sql - Office uploads failed.
--
-- material.file_type was varchar(60); the .docx/.xlsx/.pptx MIME types are
-- longer (e.g. application/vnd.openxmlformats-officedocument.presentationml.presentation
-- is 73 chars), so the insert failed. Widening keeps every value. Additive.
-- ============================================================================

alter table material alter column file_type type varchar(255);
