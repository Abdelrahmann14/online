-- ============================================================================
-- V45__material_type_by_extension.sql - what kind of file each upload is.
--
-- material.file_type held whatever the uploader's browser said. A PC without
-- the matching program says "unknown", so a PDF could not be previewed and
-- showed no icon of its own. From now on the server decides by the extension
-- (FileTypes.java, the same list); this puts the files already there right.
-- Files with any other extension keep what they have.
--
-- The checks repeat what the application already refuses. NOT VALID: they hold
-- for everything written from now on and can't stop an update over an old row.
--
-- Forward-only, idempotent.
-- ============================================================================

update material m set file_type = t.type
from (values
    ('pdf',  'application/pdf'),
    ('doc',  'application/msword'),
    ('docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
    ('xls',  'application/vnd.ms-excel'),
    ('xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
    ('ppt',  'application/vnd.ms-powerpoint'),
    ('pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'),
    ('txt',  'text/plain'),
    ('csv',  'text/csv'),
    ('rtf',  'application/rtf'),
    ('odt',  'application/vnd.oasis.opendocument.text'),
    ('ods',  'application/vnd.oasis.opendocument.spreadsheet'),
    ('odp',  'application/vnd.oasis.opendocument.presentation'),
    ('jpg',  'image/jpeg'),
    ('jpeg', 'image/jpeg'),
    ('png',  'image/png'),
    ('gif',  'image/gif'),
    ('webp', 'image/webp'),
    ('mp3',  'audio/mpeg'),
    ('m4a',  'audio/mp4'),
    ('wav',  'audio/wav'),
    ('ogg',  'audio/ogg'),
    ('mp4',  'video/mp4'),
    ('webm', 'video/webm'),
    ('zip',  'application/zip'),
    ('rar',  'application/vnd.rar'),
    ('7z',   'application/x-7z-compressed')) as t(ext, type)
where lower(substring(m.storage_key from '\.([A-Za-z0-9]+)$')) = t.ext
  and m.file_type is distinct from t.type;

alter table lecture drop constraint if exists lecture_price_check;
alter table lecture add constraint lecture_price_check check (price >= 0) not valid;
alter table exam drop constraint if exists exam_limits_check;
alter table exam add constraint exam_limits_check
    check (duration_minutes >= 0 and (max_attempts is null or max_attempts >= 1)) not valid;
alter table video drop constraint if exists video_limits_check;
alter table video add constraint video_limits_check
    check ((duration_seconds is null or duration_seconds >= 0) and (max_views is null or max_views >= 1)) not valid;
