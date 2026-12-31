package com.online.auth;

import com.online.common.config.LoginSecurityProperties;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;

/**
 * In-memory brute-force guard for the login endpoint. Three counters:
 *   - per account+IP : stops hammering one account
 *   - per IP         : stops password-spray across many accounts
 *   - per account    : notices one account hammered from many IPs (uses the
 *                      larger per-IP threshold)
 *
 * An attempt is counted BEFORE the password check, atomically (inside the map's
 * compute), so a parallel burst can't slip past the limit while every request
 * is still in bcrypt: {@link #begin} reserves a slot on each counter or refuses.
 * A wrong password keeps the slot (it becomes a failure; reaching the limit
 * locks the counter), a right one gives it back and clears the account+IP
 * counter, and an error that is neither gives it back.
 *
 * When only the per-account counter is over (the caller's own IP counters are
 * fine), the password is still checked and a correct one gets in: otherwise
 * anyone could lock the teacher out by sending wrong passwords for her email.
 * Counted per running instance.
 */
@Component
public class LoginRateLimiter {

    /** Above this many tracked keys, finished windows are swept on the next attempt. */
    static final int MAX_TRACKED = 10_000;

    /** failures + inFlight never exceed the limit; lockedUntil is set when failures reach it. */
    private record Counter(int failures, int inFlight, Instant windowStart, Instant lockedUntil) {}

    /** One login attempt's reservations; hand it back to succeeded / failed / abandoned. */
    public static final class Attempt {
        private final String accountIpKey;
        private final String ip;
        private final String emailKey;
        private final boolean blocked;
        private final boolean accountLocked;

        private Attempt(String accountIpKey, String ip, String emailKey, boolean blocked, boolean accountLocked) {
            this.accountIpKey = accountIpKey;
            this.ip = ip;
            this.emailKey = emailKey;
            this.blocked = blocked;
            this.accountLocked = accountLocked;
        }

        /** Refused outright (this caller's own counters): don't check the password. */
        public boolean blocked() {
            return blocked;
        }

        /** Only the per-account counter is over: a correct password still gets in,
         *  a wrong one is answered as locked. */
        public boolean accountLocked() {
            return accountLocked;
        }
    }

    private final ConcurrentHashMap<String, Counter> byAccountIp = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Counter> byIp = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Counter> byEmail = new ConcurrentHashMap<>();
    private final Duration window;
    private final Duration lock;
    private final int maxAttempts;
    private final int perIpMax;

    public LoginRateLimiter(LoginSecurityProperties props) {
        this.window = Duration.ofMinutes(props.windowMinutes());
        this.lock = Duration.ofMinutes(props.lockMinutes());
        this.maxAttempts = props.maxAttempts();
        this.perIpMax = props.perIpMaxAttempts();
    }

    /** Reserves this attempt on every counter, or refuses it. */
    public Attempt begin(String email, String ip) {
        Instant now = Instant.now();
        sweep(now);
        String accountIp = key(email, ip);
        String account = emailKey(email);
        if (!reserve(byAccountIp, accountIp, maxAttempts, now)) {
            return new Attempt(accountIp, ip, account, true, false);
        }
        if (!reserve(byIp, ip, perIpMax, now)) {
            finish(byAccountIp, accountIp, maxAttempts, false, now);
            return new Attempt(accountIp, ip, account, true, false);
        }
        boolean accountFree = reserve(byEmail, account, perIpMax, now);
        return new Attempt(accountIp, ip, account, false, !accountFree);
    }

    /** Right password: the account+IP counter is cleared, the other slots given back. */
    public void succeeded(Attempt a) {
        if (a.blocked) return;
        Instant now = Instant.now();
        byAccountIp.remove(a.accountIpKey);
        finish(byIp, a.ip, perIpMax, false, now);
        if (!a.accountLocked) finish(byEmail, a.emailKey, perIpMax, false, now);
    }

    /** Wrong password: every reserved slot becomes a failure. */
    public void failed(Attempt a) {
        if (a.blocked) return;
        Instant now = Instant.now();
        finish(byAccountIp, a.accountIpKey, maxAttempts, true, now);
        finish(byIp, a.ip, perIpMax, true, now);
        if (!a.accountLocked) finish(byEmail, a.emailKey, perIpMax, true, now);
    }

    /** This device's wrong guesses on the account no longer count: its owner proved
     *  themselves another way (the code on their number) and has a new password. */
    public void forgive(String email, String ip) {
        byAccountIp.remove(key(email, ip));
    }

    /** Neither right nor wrong (e.g. the database was unreachable): give the slots back. */
    public void abandoned(Attempt a) {
        if (a.blocked) return;
        Instant now = Instant.now();
        finish(byAccountIp, a.accountIpKey, maxAttempts, false, now);
        finish(byIp, a.ip, perIpMax, false, now);
        if (!a.accountLocked) finish(byEmail, a.emailKey, perIpMax, false, now);
    }

    /** Atomically takes a slot unless the counter is locked or full. */
    private boolean reserve(ConcurrentHashMap<String, Counter> map, String k, int limit, Instant now) {
        boolean[] taken = {false};
        map.compute(k, (key, c) -> {
            if (c != null && c.lockedUntil() != null) {
                if (c.lockedUntil().isAfter(now)) return c;  // locked
                c = null;                                    // lock served: start over
            }
            if (c == null || expired(c, now)) {
                taken[0] = true;
                return new Counter(0, 1, now, null);
            }
            if (c.failures() + c.inFlight() >= limit) return c; // full: failures + attempts in progress
            taken[0] = true;
            return new Counter(c.failures(), c.inFlight() + 1, c.windowStart(), null);
        });
        return taken[0];
    }

    /** Releases a slot; a failure keeps it as a failure and may start the lock. */
    private void finish(ConcurrentHashMap<String, Counter> map, String k, int limit, boolean failure, Instant now) {
        map.computeIfPresent(k, (key, c) -> {
            int inFlight = Math.max(0, c.inFlight() - 1);
            int failures = c.failures();
            Instant start = c.windowStart();
            if (c.lockedUntil() == null && expired(c, now)) { // window ended while in bcrypt
                failures = 0;
                start = now;
            }
            if (failure) failures++;
            Instant lockedUntil = c.lockedUntil();
            if (lockedUntil == null && failures >= limit) lockedUntil = now.plus(lock);
            if (failures == 0 && inFlight == 0 && lockedUntil == null) return null;
            return new Counter(failures, inFlight, start, lockedUntil);
        });
    }

    private boolean expired(Counter c, Instant now) {
        return c.windowStart().plus(window).isBefore(now);
    }

    /** Unbounded growth guard: drop counters whose window and lock are both over. */
    private void sweep(Instant now) {
        for (ConcurrentHashMap<String, Counter> map : List.of(byAccountIp, byIp, byEmail)) {
            if (map.size() > MAX_TRACKED) {
                map.entrySet().removeIf(e -> stale(e.getValue(), now));
            }
        }
    }

    private boolean stale(Counter c, Instant now) {
        boolean lockOver = c.lockedUntil() == null || !c.lockedUntil().isAfter(now);
        return lockOver && expired(c, now);
    }

    private String key(String email, String ip) {
        return emailKey(email) + "|" + ip;
    }

    private String emailKey(String email) {
        return email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    }
}
