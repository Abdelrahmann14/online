package com.online.auth.signup;

import com.online.common.config.SignupProperties;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;

/**
 * In-memory per-IP guard for the public signup. Two fixed-window counters:
 *   - created : accounts created (stops mass account creation)
 *   - tried   : any submission that reached the service (stops probing which
 *               emails are registered through the "already used" answer)
 * {@link #tryReserve} takes a slot on both atomically (inside the map's
 * compute) BEFORE the account is created, so a parallel burst can't pass the
 * check together and all create; a failed creation gives its "created" slot
 * back ({@link #releaseCreated}). Counted per running instance, like the login limiter.
 */
@Component
public class SignupRateLimiter {

    private record Window(int count, Instant start) {}

    private final ConcurrentHashMap<String, Window> created = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Window> tried = new ConcurrentHashMap<>();
    private final Duration window;
    private final int maxCreated;
    private final int maxTried;

    public SignupRateLimiter(SignupProperties props) {
        this.window = Duration.ofMinutes(props.windowMinutes());
        this.maxCreated = props.perIpMax();
        this.maxTried = props.perIpMax() * 4;
    }

    /** Counts this submission and reserves one account; false = over a limit (nothing counted). */
    public boolean tryReserve(String ip) {
        Instant now = Instant.now();
        if (!take(tried, ip, maxTried, now)) return false;
        if (!take(created, ip, maxCreated, now)) {
            give(tried, ip);
            return false;
        }
        return true;
    }

    /** Counts one submission only (no account): changing a number, for one. */
    public boolean tryAttempt(String key) {
        return take(tried, key, maxTried, Instant.now());
    }

    /** An account whose slot was given back while its number was being confirmed. */
    public void countCreated(String ip) {
        take(created, ip, maxCreated, Instant.now());
    }

    /** The reserved account was not created (bad input, email taken, error). */
    public void releaseCreated(String ip) {
        give(created, ip);
    }

    private boolean take(ConcurrentHashMap<String, Window> map, String ip, int limit, Instant now) {
        boolean[] taken = {false};
        map.compute(ip, (k, w) -> {
            if (w == null || w.start().plus(window).isBefore(now)) {
                taken[0] = true;
                return new Window(1, now);
            }
            if (w.count() >= limit) return w;
            taken[0] = true;
            return new Window(w.count() + 1, w.start());
        });
        if (map.size() > 10_000) {
            map.entrySet().removeIf(e -> e.getValue().start().plus(window).isBefore(now));
        }
        return taken[0];
    }

    private void give(ConcurrentHashMap<String, Window> map, String ip) {
        map.computeIfPresent(ip, (k, w) -> w.count() <= 1 ? null : new Window(w.count() - 1, w.start()));
    }
}
