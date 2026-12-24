package com.online.auth.security;

import com.online.common.config.JwtProperties;
import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Proxy;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

/** Tokens issued before app_user.sessions_valid_after are refused (V32). */
class SessionRevocationTest {

    @Test
    void tokenIssuedInTheSameSecondAsTheBumpOrLaterStaysValid() {
        Instant bump = Instant.parse("2026-10-11T10:00:05.700Z");

        assertThat(PermissionService.sessionValid(Instant.parse("2026-10-11T10:00:04Z"), bump)).isFalse();
        assertThat(PermissionService.sessionValid(Instant.parse("2026-10-11T10:00:05Z"), bump)).isTrue();
        assertThat(PermissionService.sessionValid(Instant.parse("2026-10-11T10:00:06Z"), bump)).isTrue();
        // Never bumped: every token is fine; no iat: refused once bumped.
        assertThat(PermissionService.sessionValid(Instant.parse("2020-01-01T00:00:00Z"), null)).isTrue();
        assertThat(PermissionService.sessionValid(null, null)).isTrue();
        assertThat(PermissionService.sessionValid(null, bump)).isFalse();
    }

    @Test
    void aPasswordChangeRevokesOlderTokensOnTheNextRequest() {
        UUID id = UUID.randomUUID();
        AppUser user = new AppUser();
        user.setId(id);
        user.setStatus("active");
        AtomicInteger reads = new AtomicInteger();
        PermissionService permissions = new PermissionService(repoReturning(user, reads));

        Instant oldToken = Instant.parse("2026-10-11T09:00:00Z");
        assertThat(permissions.authoritiesFor(id, oldToken)).isNotNull();
        assertThat(permissions.authoritiesFor(id, oldToken)).isNotNull();
        assertThat(reads).hasValue(1); // cached

        // What UserService.setPassword / changeOwnPassword do.
        user.setSessionsValidAfter(Instant.parse("2026-10-11T10:00:05.700Z"));
        permissions.evict(id); // no transaction here -> immediate

        assertThat(permissions.authoritiesFor(id, oldToken)).isNull();
        assertThat(permissions.authoritiesFor(id, Instant.parse("2026-10-11T10:00:05Z"))).isNotNull();
    }

    @Test
    void issuedTokensCarryWholeSecondIat() {
        JwtService jwt = new JwtService(new JwtProperties("s".repeat(48), 87600));
        UUID id = UUID.randomUUID();
        Instant before = Instant.now().truncatedTo(ChronoUnit.SECONDS);

        JwtService.Parsed parsed = jwt.parse(jwt.issue(id, "STUDENT"));

        assertThat(parsed.userId()).isEqualTo(id);
        assertThat(parsed.issuedAt().getNano()).isZero();
        assertThat(parsed.issuedAt()).isBetween(before, Instant.now());
        // A token issued right after a bump is accepted by the check above.
        assertThat(PermissionService.sessionValid(parsed.issuedAt(), before)).isTrue();
    }

    /** A UserRepository whose only working call is findWithAuthoritiesById. */
    private static UserRepository repoReturning(AppUser user, AtomicInteger reads) {
        return (UserRepository) Proxy.newProxyInstance(UserRepository.class.getClassLoader(),
                new Class<?>[]{UserRepository.class}, (proxy, method, args) -> {
                    if (method.getName().equals("findWithAuthoritiesById")) {
                        reads.incrementAndGet();
                        return user.getId().equals(args[0]) ? Optional.of(user) : Optional.empty();
                    }
                    throw new UnsupportedOperationException(method.getName());
                });
    }
}
