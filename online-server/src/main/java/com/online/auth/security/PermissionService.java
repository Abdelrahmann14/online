package com.online.auth.security;

import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Resolves a user's authorities from the DB - ROLE_&lt;name&gt; plus
 * PERM_&lt;code&gt; from role permissions and direct grants. Permissions are NOT
 * baked into the token; they are resolved per request but cached 60s per user,
 * so a grant change takes effect within 60s with no token round-trip. Callers
 * evict explicitly on a grant change for immediate effect.
 *
 * Also the token revocation check: a token issued before the account's
 * sessions_valid_after (moved on every password change) grants nothing. The
 * password change evicts, so the next request already sees the new value.
 */
@Service
public class PermissionService {

    private static final Duration TTL = Duration.ofSeconds(60);

    /** authorities == null: the account is gone or suspended. */
    private record Cached(List<GrantedAuthority> authorities, Instant sessionsValidAfter, Instant expiresAt) {}

    private final UserRepository users;
    private final ConcurrentHashMap<UUID, Cached> cache = new ConcurrentHashMap<>();
    /** Bumped by every evict, so a read that raced one is not kept (see cached). */
    private final AtomicLong evictions = new AtomicLong();

    public PermissionService(UserRepository users) {
        this.users = users;
    }

    /** Null when the account is gone or suspended, or the token predates the
     *  last password change: the token no longer grants access. */
    public List<GrantedAuthority> authoritiesFor(UUID userId, Instant tokenIssuedAt) {
        Cached c = cached(userId);
        if (c.authorities() == null || !sessionValid(tokenIssuedAt, c.sessionsValidAfter())) return null;
        return c.authorities();
    }

    /**
     * No bump yet (null) = every token is valid; a token without iat is not.
     * iat is whole seconds, so a token from the second of the bump itself may be
     * older than it (whoever knew the old password, signing in over and over):
     * it is refused, and new ones are dated from the next second on.
     */
    static boolean sessionValid(Instant tokenIssuedAt, Instant sessionsValidAfter) {
        if (sessionsValidAfter == null) return true;
        if (tokenIssuedAt == null) return false;
        return !tokenIssuedAt.isBefore(sessionsFrom(sessionsValidAfter));
    }

    /** The first iat accepted after a bump: the bump rounded up to a whole second. */
    public static Instant sessionsFrom(Instant sessionsValidAfter) {
        if (sessionsValidAfter == null) return null;
        Instant second = sessionsValidAfter.truncatedTo(ChronoUnit.SECONDS);
        return second.equals(sessionsValidAfter) ? second : second.plusSeconds(1);
    }

    /** Drop the cached authorities for a user (call after changing their grants
     *  or password). Inside a transaction this runs after commit, so a concurrent
     *  request can't re-cache the old values between the evict and the commit. */
    public void evict(UUID userId) {
        afterCommit(() -> {
            evictions.incrementAndGet();
            cache.remove(userId);
        });
    }

    public void evictAll() {
        afterCommit(() -> {
            evictions.incrementAndGet();
            cache.clear();
        });
    }

    private Cached cached(UUID userId) {
        Cached hit = cache.get(userId);
        if (hit != null && hit.expiresAt().isAfter(Instant.now())) {
            return hit;
        }
        long before = evictions.get();
        Cached fresh = resolve(userId);
        cache.put(userId, fresh);
        // An evict ran while we were reading: our row may predate its commit
        // (an old password's sessions_valid_after, revoked grants). Serve it
        // to this one request but don't keep it for the next minute.
        if (evictions.get() != before) cache.remove(userId, fresh);
        return fresh;
    }

    private static void afterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    private Cached resolve(UUID userId) {
        Instant expiresAt = Instant.now().plus(TTL);
        AppUser user = users.findWithAuthoritiesById(userId).orElse(null);
        if (user == null || !"active".equals(user.getStatus())) return new Cached(null, null, expiresAt);
        Set<GrantedAuthority> auths = new HashSet<>();
        user.getRoles().forEach(role -> {
            auths.add(new SimpleGrantedAuthority("ROLE_" + role.getName()));
            role.getPermissions().forEach(p -> auths.add(new SimpleGrantedAuthority("PERM_" + p.getCode())));
        });
        user.getDirectPermissions().forEach(p -> auths.add(new SimpleGrantedAuthority("PERM_" + p.getCode())));
        return new Cached(List.copyOf(auths), user.getSessionsValidAfter(), expiresAt);
    }
}
