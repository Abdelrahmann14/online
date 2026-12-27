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
 *
 * A try is taken BEFORE its code is looked up and given back when the code was
 * right, so guesses sent all at once can't pass the limit together.
 */
@Component
public class RedeemRateLimiter {

    static final int MAX_FAILURES = 10;
    private static final Duration WINDOW = Duration.ofMinutes(10);

    private record Counter(int count, Instant windowStart) {}

    private final ConcurrentHashMap<UUID, Counter> byUser = new ConcurrentHashMap<>();

    /** Takes one of the window's tries; false when none is left. */
    public boolean tryAcquire(UUID userId) {
        Instant now = Instant.now();
        boolean[] taken = {false};
        byUser.compute(userId, (k, c) -> {
            Counter current = c == null || expired(c, now) ? new Counter(0, now) : c;
            if (current.count() >= MAX_FAILURES) return current;
            taken[0] = true;
            return new Counter(current.count() + 1, current.windowStart());
        });
        return taken[0];
    }

    /** Gives a try back: the code was not a wrong guess. */
    public void release(UUID userId) {
        byUser.computeIfPresent(userId, (k, c) -> c.count() <= 1 ? null : new Counter(c.count() - 1, c.windowStart()));
    }

    private static boolean expired(Counter c, Instant now) {
        return c.windowStart().plus(WINDOW).isBefore(now);
    }
}
