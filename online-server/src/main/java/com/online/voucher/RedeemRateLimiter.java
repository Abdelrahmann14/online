package com.online.voucher;

import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * In-memory guard against code guessing: per student, at most MAX_FAILURES
 * wrong / used codes (check, redeem or buy) within WINDOW. Once reached, every
 * code attempt is refused until the window runs out. Counted per running instance.
 */
@Component
public class RedeemRateLimiter {

    private static final int MAX_FAILURES = 10;
    private static final Duration WINDOW = Duration.ofMinutes(10);

    private record Counter(int count, Instant windowStart) {}

    private final ConcurrentHashMap<UUID, Counter> byUser = new ConcurrentHashMap<>();

    /** True while the student used up the failures of the current window. */
    public boolean isBlocked(UUID userId) {
        Counter c = byUser.get(userId);
        if (c == null) return false;
        if (expired(c, Instant.now())) {
            byUser.remove(userId, c);
            return false;
        }
        return c.count() >= MAX_FAILURES;
    }

    public void recordFailure(UUID userId) {
        Instant now = Instant.now();
        byUser.compute(userId, (k, c) -> c == null || expired(c, now)
                ? new Counter(1, now)
                : new Counter(c.count() + 1, c.windowStart()));
    }

    private static boolean expired(Counter c, Instant now) {
        return c.windowStart().plus(WINDOW).isBefore(now);
    }
}
