package com.online.auth.security;

import com.online.common.config.JwtProperties;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import java.util.UUID;

/**
 * Issues and verifies HS256 tokens. Claims: sub = userId, role = primary role
 * name (for coarse client routing only - real enforcement is server-side, from
 * DB-resolved permissions, never from the token), iat = issue time in whole
 * seconds (checked against app_user.sessions_valid_after, see PermissionService),
 * jti = the token's own id (logout revokes exactly this token, see TokenRevocation).
 * <p>
 * A token is accepted for at most app.jwt.ttl-hours after its iat, whatever exp
 * it carries: tokens issued under the old 10-year setting end too.
 */
@Service
public class JwtService {

    /** What a verified token says. jti is null on tokens issued before V36. */
    public record Parsed(UUID userId, Instant issuedAt, UUID jti, Instant expiresAt) {
        public Parsed(UUID userId, Instant issuedAt) {
            this(userId, issuedAt, null, null);
        }
    }

    private final SecretKey key;
    private final long ttlHours;

    public JwtService(JwtProperties props) {
        this.key = Keys.hmacShaKeyFor(props.secret().getBytes(StandardCharsets.UTF_8));
        this.ttlHours = props.ttlHours();
    }

    /** @param from when the session starts (see AuthService.issueSession); up to a second ahead of now */
    public String issue(UUID userId, String role, Instant from) {
        // JWT times are whole seconds; truncating here keeps iat exactly what
        // the session check compares against.
        Instant iat = from.truncatedTo(ChronoUnit.SECONDS);
        return Jwts.builder()
                .id(UUID.randomUUID().toString())
                .subject(userId.toString())
                .claim("role", role)
                .issuedAt(Date.from(iat))
                .expiration(Date.from(iat.plusSeconds(ttlHours * 3600)))
                .signWith(key)
                .compact();
    }

    /** The claims of a valid token, or throws if invalid/expired/too old. */
    public Parsed parse(String token) {
        Claims claims = Jwts.parser().verifyWith(key).build()
                .parseSignedClaims(token).getPayload();
        Date iat = claims.getIssuedAt();
        if (iat == null || iat.toInstant().plusSeconds(ttlHours * 3600).isBefore(Instant.now())) {
            throw new JwtException("token too old");
        }
        UUID jti = null;
        try {
            if (claims.getId() != null) jti = UUID.fromString(claims.getId());
        } catch (IllegalArgumentException ignored) {
            // not one of ours: treated like a token without jti
        }
        Date exp = claims.getExpiration();
        Instant expiresAt = iat.toInstant().plusSeconds(ttlHours * 3600);
        if (exp != null && exp.toInstant().isBefore(expiresAt)) expiresAt = exp.toInstant();
        return new Parsed(UUID.fromString(claims.getSubject()), iat.toInstant(), jti, expiresAt);
    }
}
