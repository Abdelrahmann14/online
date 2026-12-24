-- The teacher's YouTube channel, linked once by staff (OAuth), so the
-- transcripts of the platform's videos can come from YouTube's own captions.
-- One row at most. refresh_token is AES-GCM encrypted by the backend.
create table youtube_link (
    id              smallint    primary key default 1 check (id = 1),
    channel_id      text        not null,
    channel_title   text        not null,
    refresh_token   text        not null,
    connected_by    uuid        references app_user(id) on delete set null,
    connected_at    timestamptz not null default now()
);
alter table youtube_link enable row level security;

-- Where a transcript's text came from: Whisper (the lesson's audio) or YouTube's captions.
alter table video_transcript add column source text check (source in ('whisper', 'youtube'));
update video_transcript set source = 'whisper' where segments is not null;
