-- ============================================================================
-- V29__drop_assistant_and_transcripts.sql - the smart assistant and the video
-- transcripts (Whisper / YouTube captions) were removed from the platform.
--
-- V22-V28 are kept as history so databases that already ran them still
-- validate; this drops what they created, including the two transcript
-- permissions (their role/user grants go with them by cascade).
-- ============================================================================

drop table if exists assistant_message;
drop table if exists assistant_thread;
drop table if exists assistant_embedding;
drop table if exists transcript_chunk;
drop table if exists video_transcript;
drop table if exists youtube_link;

delete from permission where code in ('read:lecture:transcripts', 'update:lecture:transcripts');
