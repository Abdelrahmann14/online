-- ============================================================================
-- V26__assistant_embedding_cache.sql - embeddings of the assistant's generated
-- texts (lecture cards, platform guide, sample questions), kept by the SHA-256
-- of the text so a restart doesn't re-embed everything on two CPU cores.
-- Same vector format as transcript_chunk (float32 little-endian, L2-normalized).
-- ============================================================================

create table assistant_embedding (
    hash            text primary key,
    embedding       bytea       not null,
    created_at      timestamptz not null default now()
);
alter table assistant_embedding enable row level security;
