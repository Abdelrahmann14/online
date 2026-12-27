package com.online.auth;

import com.online.common.config.LoginSecurityProperties;
import com.online.common.web.ClientIp;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;

class LoginRateLimiterTest {

    /** 5 per account+IP, 20 per IP and per account, 15-minute window and lock. */
    private final LoginRateLimiter limiter = new LoginRateLimiter(new LoginSecurityProperties(5, 20, 15, 15));

    @Test
    void aParallelBurstGetsNoMoreThanTheLimit() throws Exception {
        List<LoginRateLimiter.Attempt> attempts = burst(64, () -> limiter.begin("teacher@gmail.com", "1.1.1.1"));

        List<LoginRateLimiter.Attempt> allowed = attempts.stream().filter(a -> !a.blocked()).toList();
        assertThat(allowed).hasSize(5);

        allowed.forEach(limiter::failed);
        assertThat(limiter.begin("teacher@gmail.com", "1.1.1.1").blocked()).isTrue();
    }

    @Test
    void aRightPasswordGivesItsSlotBackAndClearsTheAccountIpCounter() {
        for (int i = 0; i < 4; i++) limiter.failed(limiter.begin("a@gmail.com", "2.2.2.2"));
        limiter.succeeded(limiter.begin("a@gmail.com", "2.2.2.2"));

        for (int i = 0; i < 4; i++) {
            LoginRateLimiter.Attempt a = limiter.begin("a@gmail.com", "2.2.2.2");
            assertThat(a.blocked()).isFalse();
            limiter.failed(a);
        }
        // 4 + 4 failures, but the success in between cleared the first four.
        assertThat(limiter.begin("a@gmail.com", "2.2.2.2").blocked()).isFalse();
    }

    @Test
    void anAbandonedAttemptDoesNotCount() {
        for (int i = 0; i < 10; i++) limiter.abandoned(limiter.begin("b@gmail.com", "3.3.3.3"));
        assertThat(limiter.begin("b@gmail.com", "3.3.3.3").blocked()).isFalse();
    }

    @Test
    void theIpCounterBlocksPasswordSprayOutright() {
        for (int i = 0; i < 20; i++) limiter.failed(limiter.begin("user" + i + "@gmail.com", "4.4.4.4"));

        LoginRateLimiter.Attempt next = limiter.begin("someone-else@gmail.com", "4.4.4.4");
        assertThat(next.blocked()).isTrue();
    }

    @Test
    void guessesFromManyIpsDoNotLockTheOwnerOut() {
        for (int i = 0; i < 20; i++) limiter.failed(limiter.begin("teacher@gmail.com", "10.0.0." + i));

        // The owner's own IP is clean: not refused, the password is checked
        // (a right one gets in, a wrong one is answered as locked).
        LoginRateLimiter.Attempt owner = limiter.begin("teacher@gmail.com", "5.5.5.5");
        assertThat(owner.blocked()).isFalse();
        assertThat(owner.accountLocked()).isTrue();
        limiter.succeeded(owner);
    }

    @Test
    void oneIpv6LineIsOneCallerHoweverManyAddressesItUses() {
        for (int i = 0; i < 5; i++) {
            limiter.failed(limiter.begin("teacher@gmail.com", ip("2a01:4f8:1:2:" + i + "::9")));
        }
        assertThat(limiter.begin("teacher@gmail.com", ip("2a01:4f8:1:2:ffff:1:2:3")).blocked()).isTrue();
        assertThat(limiter.begin("teacher@gmail.com", ip("2a01:4f8:1:3::9")).blocked()).isFalse();
    }

    private static String ip(String address) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr(address);
        return ClientIp.of(request);
    }

    private static <T> List<T> burst(int n, Callable<T> task) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(n);
        try {
            CountDownLatch go = new CountDownLatch(1);
            List<Future<T>> futures = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                futures.add(pool.submit(() -> {
                    go.await();
                    return task.call();
                }));
            }
            go.countDown();
            List<T> out = new ArrayList<>();
            for (Future<T> f : futures) out.add(f.get());
            return out;
        } finally {
            pool.shutdownNow();
        }
    }
}
