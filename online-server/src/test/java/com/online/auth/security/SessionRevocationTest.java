package com.online.auth.security;

import com.online.auth.AuthService;
import com.online.auth.signup.SignupRequestService;
import com.online.common.config.JwtProperties;
import com.online.common.exception.BusinessRuleException;
import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.lang.reflect.Proxy;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Tokens issued before app_user.sessions_valid_after are refused (V32). */
class SessionRevocationTest {

    @Test
    void aTokenFromTheSecondOfTheBumpItselfMayBeOlderAndIsRefused() {
        Instant bump = Instant.parse("2026-10-11T10:00:05.700Z");

        assertThat(PermissionService.sessionValid(Instant.parse("2026-10-11T10:00:04Z"), bump)).isFalse();
        assertThat(PermissionService.sessionValid(Instant.parse("2026-10-11T10:00:05Z"), bump)).isFalse();
        assertThat(PermissionService.sessionValid(Instant.parse("2026-10-11T10:00:06Z"), bump)).isTrue();
        assertThat(PermissionService.sessionValid(Instant.parse("2026-10-11T10:00:05Z"), Instant.parse("2026-10-11T10:00:05Z"))).isTrue();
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
        assertThat(permissions.authoritiesFor(id, Instant.parse("2026-10-11T10:00:06Z"))).isNotNull();
    }

    @Test
    void issuedTokensCarryWholeSecondIat() {
        JwtService jwt = new JwtService(new JwtProperties("s".repeat(48), 87600));
        UUID id = UUID.randomUUID();
        Instant before = Instant.now().truncatedTo(ChronoUnit.SECONDS);

        JwtService.Parsed parsed = jwt.parse(jwt.issue(id, "STUDENT", Instant.now()));

        assertThat(parsed.userId()).isEqualTo(id);
        assertThat(parsed.issuedAt().getNano()).isZero();
        assertThat(parsed.issuedAt()).isBetween(before, Instant.now());
    }

    @Test
    void whoeverChangedThePasswordStaysInAndASignInWithTheOldOneDoesNot() {
        JwtService jwt = new JwtService(new JwtProperties("s".repeat(48), 720));
        PasswordEncoder encoder = mock(PasswordEncoder.class);
        UserRepository users = mock(UserRepository.class);
        AuthService auth = new AuthService(users, encoder, jwt, mock(SignupRequestService.class));
        AppUser user = new AppUser();
        user.setStatus("active");
        user.setPasswordHash("old");
        when(users.findByEmailIgnoreCase("a@x.com")).thenReturn(Optional.of(user));
        AtomicReference<Instant> bump = new AtomicReference<>();
        when(encoder.matches("old-password", "old")).thenAnswer(inv -> {
            bump.set(Instant.now()); // staff save a new password while this one is being checked
            return true;
        });

        Instant thief = jwt.parse(auth.login("a@x.com", "old-password").token()).issuedAt();
        assertThat(PermissionService.sessionValid(thief, bump.get())).isFalse();

        // The device that changed its own password, answered in the same instant.
        user.setSessionsValidAfter(bump.get());
        Instant owner = jwt.parse(auth.issueSession(user).token()).issuedAt();
        assertThat(PermissionService.sessionValid(owner, bump.get())).isTrue();
    }

    /** Only whoever knows the password hears that the account is suspended; to anyone else it is a wrong password. */
    @Test
    void aSuspendedAccountIsToldSoOnlyWithTheRightPassword() {
        PasswordEncoder encoder = mock(PasswordEncoder.class);
        UserRepository users = mock(UserRepository.class);
        AuthService auth = new AuthService(users, encoder, new JwtService(new JwtProperties("s".repeat(48), 720)),
                mock(SignupRequestService.class));
        AppUser user = new AppUser();
        user.setStatus("inactive");
        user.setPasswordHash("hash");
        when(users.findByEmailIgnoreCase("a@x.com")).thenReturn(Optional.of(user));
        when(encoder.matches("right", "hash")).thenReturn(true);

        assertThatThrownBy(() -> auth.login("a@x.com", "right"))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("تم إيقاف حسابك");
        assertThatThrownBy(() -> auth.login("a@x.com", "wrong")).isInstanceOf(BadCredentialsException.class);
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
