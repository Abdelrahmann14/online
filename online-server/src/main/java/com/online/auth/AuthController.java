package com.online.auth;

import com.online.auth.dto.AuthUser;
import com.online.auth.dto.LoginRequest;
import com.online.auth.dto.LoginResponse;
import com.online.common.exception.TooManyAttemptsException;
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
    private final com.online.auth.security.JwtService jwtService;
    private final com.online.auth.security.TokenRevocation revocation;
    private final com.online.auth.security.PermissionService permissions;

    public AuthController(AuthService authService, LoginRateLimiter rateLimiter,
                          com.online.auth.security.JwtService jwtService,
                          com.online.auth.security.TokenRevocation revocation,
                          com.online.auth.security.PermissionService permissions) {
        this.authService = authService;
        this.rateLimiter = rateLimiter;
        this.jwtService = jwtService;
        this.revocation = revocation;
        this.permissions = permissions;
    }

    @PostMapping("/login")
    public LoginResponse login(@Valid @RequestBody LoginRequest req, HttpServletRequest http) {
        String ip = clientIp(http);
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
     * Public and always 204: an already invalid token has nothing to end.
     */
    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest http) {
        String header = http.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")) {
            try {
                com.online.auth.security.JwtService.Parsed t = jwtService.parse(header.substring(7));
                if (t.jti() != null) {
                    revocation.revoke(t.jti(), t.userId(), t.expiresAt());
                } else {
                    revocation.revokeAllBefore(t.userId(), java.time.Instant.now());
                    permissions.evict(t.userId());
                }
            } catch (Exception ignored) {
                // invalid / expired token: nothing to end
            }
        }
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/me")
    public AuthUser me(@AuthenticationPrincipal String userId) {
        return authService.me(UUID.fromString(userId));
    }

    /** The TCP peer. X-Forwarded-For is client-controlled, so it's never read here;
     *  behind a proxy, server.forward-headers-strategy makes Spring resolve it. */
    private String clientIp(HttpServletRequest http) {
        return http.getRemoteAddr();
    }
}
