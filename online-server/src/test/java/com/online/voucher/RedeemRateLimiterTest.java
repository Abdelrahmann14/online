package com.online.voucher;

import org.junit.jupiter.api.Test;

import java.util.UUID;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

class RedeemRateLimiterTest {

    private final RedeemRateLimiter limiter = new RedeemRateLimiter();
    private final UUID student = UUID.randomUUID();

    @Test
    void guessesSentAllAtOnceCannotPassTheLimitTogether() {
        long looked = IntStream.range(0, 500).parallel().filter(i -> limiter.tryAcquire(student)).count();

        assertThat(looked).isEqualTo(RedeemRateLimiter.MAX_FAILURES);
        assertThat(limiter.tryAcquire(UUID.randomUUID())).isTrue(); // others are not affected
    }

    @Test
    void rightCodesNeverUseTheLimitUp() {
        for (int i = 0; i < 100; i++) {
            assertThat(limiter.tryAcquire(student)).isTrue();
            limiter.release(student);
        }
        // Wrong ones between right ones still add up.
        for (int i = 0; i < RedeemRateLimiter.MAX_FAILURES; i++) {
            assertThat(limiter.tryAcquire(student)).isTrue();
            if (i < RedeemRateLimiter.MAX_FAILURES - 1) {
                assertThat(limiter.tryAcquire(student)).isTrue();
                limiter.release(student);
            }
        }
        assertThat(limiter.tryAcquire(student)).isFalse();
    }
}
