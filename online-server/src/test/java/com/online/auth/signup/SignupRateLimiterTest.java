package com.online.auth.signup;

import com.online.common.config.SignupProperties;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;

class SignupRateLimiterTest {

    /** 5 accounts (20 submissions) per IP per hour. */
    private final SignupRateLimiter limiter = new SignupRateLimiter(new SignupProperties(true, 5, 60));

    @Test
    void aParallelBurstCreatesNoMoreThanTheLimit() throws Exception {
        int n = 64;
        ExecutorService pool = Executors.newFixedThreadPool(n);
        try {
            CountDownLatch go = new CountDownLatch(1);
            List<Future<Boolean>> futures = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                futures.add(pool.submit(() -> {
                    go.await();
                    return limiter.tryReserve("1.1.1.1");
                }));
            }
            go.countDown();
            int reserved = 0;
            for (Future<Boolean> f : futures) if (f.get()) reserved++;
            assertThat(reserved).isEqualTo(5);
        } finally {
            pool.shutdownNow();
        }
        assertThat(limiter.tryReserve("1.1.1.1")).isFalse();
    }

    @Test
    void aFailedCreationGivesItsAccountSlotBack() {
        for (int i = 0; i < 5; i++) assertThat(limiter.tryReserve("2.2.2.2")).isTrue();
        assertThat(limiter.tryReserve("2.2.2.2")).isFalse();

        limiter.releaseCreated("2.2.2.2");
        assertThat(limiter.tryReserve("2.2.2.2")).isTrue();
    }

    @Test
    void lookingNumbersUpHasItsOwnLimit() {
        for (int i = 0; i < 30; i++) assertThat(limiter.tryNumber("4.4.4.4")).isTrue();
        assertThat(limiter.tryNumber("4.4.4.4")).isFalse();
        assertThat(limiter.tryReserve("4.4.4.4")).isTrue(); // the form can still be sent
    }

    @Test
    void failedSubmissionsStillCountAgainstTheProbeLimit() {
        // e.g. 20 "this email is already registered" answers
        for (int i = 0; i < 20; i++) {
            assertThat(limiter.tryReserve("3.3.3.3")).isTrue();
            limiter.releaseCreated("3.3.3.3");
        }
        assertThat(limiter.tryReserve("3.3.3.3")).isFalse();
    }
}
