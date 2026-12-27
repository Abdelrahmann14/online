package com.online.auth;

import com.online.auth.dto.AuthUser;
import com.online.auth.dto.LoginRequest;
import com.online.auth.dto.LoginResponse;
import com.online.auth.security.JwtService;
import com.online.auth.security.PermissionService;
import com.online.auth.security.TokenRevocation;
import com.online.common.exception.TooManyAttemptsException;
import com.online.common.web.ClientIp;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * Auth endpoints. The rate limiter lives here because only the web layer knows
 * the caller's IP; every attempt takes a slot up front and only a genuine wrong
 * password keeps it.
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final LoginRateLimiter rateLimiter;
    private final JwtService jwtService;
    private final TokenRevocation revocation;
    private final PermissionService permissions;

    public AuthController(AuthService authService, LoginRateLimiter rateLimiter,
                          JwtService jwtService, TokenRevocation revocation, PermissionService permissions) {
        this.authService = authService;
        this.rateLimiter = rateLimiter;
        this.jwtService = jwtService;
        this.revocation = revocation;
        this.permissions = permissions;
    }

    @PostMapping("/login")
    public LoginResponse login(@Valid @RequestBody LoginRequest req, HttpServletRequest http) {
        String ip = ClientIp.of(http);
        // Counted before the password check, so a parallel burst can't overrun the limit.
        LoginRateLimiter.Attempt attempt = rateLimiter.begin(req.email(), ip);
        if (attempt.blocked()) {
            throw tooMany();
        }
        boolean settled = false;
        try {
            LoginResponse res = authService.login(req.email(), req.password());
            rateLimiter.succeeded(attempt);
            settled = true;
            return res;
        } catch (BadCredentialsException ex) {
            rateLimiter.failed(attempt);
            settled = true;
            // Only the account's own counter is over (guesses from elsewhere):
            // the right password got in above, a wrong one is told to wait.
            if (attempt.accountLocked()) throw tooMany();
            throw ex;
        } finally {
            if (!settled) rateLimiter.abandoned(attempt);
        }
    }

    private static TooManyAttemptsException tooMany() {
        return new TooManyAttemptsException("محاولات كثيرة. حاول بعد قليل");
    }

    /**
     * Ends the session of THIS token on the server (V36): its jti is revoked,
     * so the token is refused from now on even if it was copied. The account's
     * other devices stay signed in. A token from before V36 (no jti) can only
     * be ended together with every other older token of the account.
     * Public, and 204 for a token that is already dead: it has nothing to end
     * (and one without a jti must not end the account's live sessions). A token
     * that could not be ended (the database is down) is an error, not a quiet 204.
     */
    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest http) {
        String header = http.getHeader("Authorization");
        JwtService.Parsed t = header == null || !header.startsWith("Bearer ") ? null : parse(header.substring(7));
        if (t != null && t.jti() != null) {
            revocation.revoke(t.jti(), t.userId(), t.expiresAt());
        } else if (t != null && permissions.authoritiesFor(t.userId(), t.issuedAt()) != null) {
            revocation.revokeAllBefore(t.userId(), java.time.Instant.now());
            permissions.evict(t.userId());
        }
        return ResponseEntity.noContent().build();
    }

    private JwtService.Parsed parse(String token) {
        try {
            return jwtService.parse(token);
        } catch (RuntimeException invalid) {
            return null;
        }
    }

    @GetMapping("/me")
    public AuthUser me(@AuthenticationPrincipal String userId) {
        return authService.me(UUID.fromString(userId));
    }
}
