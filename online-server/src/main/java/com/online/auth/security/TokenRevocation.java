package com.online.auth.security;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Server-side logout (V36). Logging out stores the token's jti in
 * revoked_token until the token would have expired; the JWT filter refuses a
 * revoked jti. Only that one token dies: the account's other devices stay in.
 * <p>
 * The check runs on every request, so answers are cached: a revoked jti for
 * good (it never comes back), a "still valid" one for {@link #VALID_TTL}. A
 * logout on this server is effective at once (the cache is updated directly).
 */
@Service
public class TokenRevocation {

    private static final Logger log = LoggerFactory.getLogger(TokenRevocation.class);
    static final Duration VALID_TTL = Duration.ofSeconds(60);
    private static final int MAX_CACHE = 50_000;

    private final NamedParameterJdbcTemplate jdbc;
    /** jti -> until when the answer may be reused; Instant.MAX = revoked. */
    private final ConcurrentHashMap<UUID, Instant> cache = new ConcurrentHashMap<>();

    public TokenRevocation(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public boolean isRevoked(UUID jti) {
        if (jti == null) return false;
        Instant hit = cache.get(jti);
        Instant now = Instant.now();
        if (hit != null) {
            if (hit == Instant.MAX) return true;
            if (hit.isAfter(now)) return false;
        }
        boolean revoked = Boolean.TRUE.equals(jdbc.queryForObject(
                "select exists (select 1 from revoked_token where jti = :j)",
                new MapSqlParameterSource("j", jti), Boolean.class));
        if (cache.size() > MAX_CACHE) cache.clear();
        // A logout that landed while we were reading wins: our "still valid" is older than it.
        Instant kept = cache.merge(jti, revoked ? Instant.MAX : now.plus(VALID_TTL),
                (old, fresh) -> old == Instant.MAX ? old : fresh);
        return kept == Instant.MAX;
    }

    /** Kills one token. Idempotent; an account deleted meanwhile has no tokens left to kill. */
    public void revoke(UUID jti, UUID userId, Instant expiresAt) {
        jdbc.update("""
                insert into revoked_token (jti, user_id, expires_at)
                select :j, id, :e from app_user where id = :u
                on conflict (jti) do nothing""",
                new MapSqlParameterSource("j", jti).addValue("u", userId)
                        .addValue("e", Timestamp.from(expiresAt != null ? expiresAt : Instant.now().plus(Duration.ofDays(31)))));
        cache.put(jti, Instant.MAX);
    }

    /** A token without a jti (issued before V36) can only be ended with every
     *  older token of the account: moves app_user.sessions_valid_after. */
    public void revokeAllBefore(UUID userId, Instant now) {
        jdbc.update("update app_user set sessions_valid_after = :t where id = :u",
                new MapSqlParameterSource("t", Timestamp.from(now)).addValue("u", userId));
    }

    /** Daily: rows of tokens that have expired anyway are no longer needed. */
    @Scheduled(cron = "0 17 4 * * *", zone = "Africa/Cairo")
    public void purgeExpired() {
        try {
            int n = jdbc.update("delete from revoked_token where expires_at < now()", new MapSqlParameterSource());
            if (n > 0) log.info("Purged {} expired revoked tokens", n);
        } catch (RuntimeException e) {
            log.warn("Revoked token purge failed: {}", e.getMessage());
        }
    }
}
