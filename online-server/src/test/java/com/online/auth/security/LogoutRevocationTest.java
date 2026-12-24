package com.online.auth.security;

import com.online.auth.AuthController;
import com.online.auth.AuthService;
import com.online.auth.LoginRateLimiter;
import com.online.common.config.JwtProperties;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** F: logout kills that token on the server; other devices stay in; 30-day cap. */
class LogoutRevocationTest {

    private static final String SECRET = "s".repeat(48);
    private final JwtService jwt = new JwtService(new JwtProperties(SECRET, 720));
    private final NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
    private final Set<UUID> revokedRows = new HashSet<>();
    private final TokenRevocation revocation = new TokenRevocation(jdbc);
    private final PermissionService permissions = mock(PermissionService.class);
    private final UUID user = UUID.randomUUID();

    {
        when(jdbc.update(anyString(), any(SqlParameterSource.class))).thenAnswer(inv -> {
            SqlParameterSource p = inv.getArgument(1);
            if (p.hasValue("j")) revokedRows.add((UUID) p.getValue("j"));
            return 1;
        });
        when(jdbc.queryForObject(anyString(), any(SqlParameterSource.class), eq(Boolean.class)))
                .thenAnswer(inv -> revokedRows.contains((UUID) ((SqlParameterSource) inv.getArgument(1)).getValue("j")));
        when(permissions.authoritiesFor(eq(user), any())).thenReturn(List.of(new SimpleGrantedAuthority("ROLE_STUDENT")));
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void logoutRevokesOnlyThatToken() throws Exception {
        String phone = jwt.issue(user, "STUDENT");
        String laptop = jwt.issue(user, "STUDENT");
        assertThat(jwt.parse(phone).jti()).isNotNull().isNotEqualTo(jwt.parse(laptop).jti());
        assertThat(authenticates(phone)).isTrue();

        AuthController controller = new AuthController(mock(AuthService.class), mock(LoginRateLimiter.class),
                jwt, revocation, permissions);
        MockHttpServletRequest logout = new MockHttpServletRequest("POST", "/api/auth/logout");
        logout.addHeader("Authorization", "Bearer " + phone);
        assertThat(controller.logout(logout).getStatusCode().value()).isEqualTo(204);

        assertThat(authenticates(phone)).isFalse();   // dead at once, even if copied
        assertThat(authenticates(laptop)).isTrue();   // the other device stays in

        // A fresh server instance (empty cache) still refuses it: it is stored.
        TokenRevocation restarted = new TokenRevocation(jdbc);
        assertThat(restarted.isRevoked(jwt.parse(phone).jti())).isTrue();
        assertThat(restarted.isRevoked(jwt.parse(laptop).jti())).isFalse();
    }

    @Test
    void tokensOlderThanThirtyDaysAreRefusedWhateverTheirExp() {
        Instant iat = Instant.now().minus(31, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        String old = Jwts.builder().subject(user.toString())
                .issuedAt(Date.from(iat)).expiration(Date.from(iat.plus(3650, ChronoUnit.DAYS)))
                .signWith(Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8))).compact();
        assertThatThrownBy(() -> jwt.parse(old)).isInstanceOf(io.jsonwebtoken.JwtException.class);

        Instant recent = Instant.now().minus(29, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        String ok = Jwts.builder().subject(user.toString())
                .issuedAt(Date.from(recent)).expiration(Date.from(recent.plus(3650, ChronoUnit.DAYS)))
                .signWith(Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8))).compact();
        JwtService.Parsed parsed = jwt.parse(ok);
        assertThat(parsed.jti()).isNull(); // pre-V36 token
        assertThat(parsed.expiresAt()).isEqualTo(recent.plus(30, ChronoUnit.DAYS));
    }

    private boolean authenticates(String token) throws Exception {
        SecurityContextHolder.clearContext();
        JwtAuthenticationFilter filter = new JwtAuthenticationFilter(jwt, permissions, revocation);
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/auth/me");
        req.addHeader("Authorization", "Bearer " + token);
        filter.doFilter(req, new MockHttpServletResponse(), mock(FilterChain.class));
        return SecurityContextHolder.getContext().getAuthentication() != null;
    }
}
