-- ============================================================================
-- V20__drop_video_transcript.sql - the video transcript feature was removed.
--
-- V18 added video.transcript; it is kept as history so databases that already
-- ran it stay valid, and the column goes away here.
-- ============================================================================

alter table video drop column if exists transcript;
