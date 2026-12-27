package com.online.auth.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.online.common.exception.GlobalExceptionHandler;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.lang.NonNull;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;

/**
 * Reads a Bearer token, verifies it, and populates the security context with the
 * user's DB-resolved authorities. A bad or expired token leaves the context
 * empty; the entry point then answers 401.
 * <p>
 * A token that could not be CHECKED (the database is restarting or out of
 * connections) is not a bad token: that answers 503. A 401 makes the web app
 * drop the session, so one short database failure used to sign out everybody
 * who had the platform open.
 */
@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(JwtAuthenticationFilter.class);

    private final JwtService jwtService;
    private final PermissionService permissions;
    private final TokenRevocation revocation;
    private final ObjectMapper mapper;

    public JwtAuthenticationFilter(JwtService jwtService, PermissionService permissions, TokenRevocation revocation,
                                   ObjectMapper mapper) {
        this.jwtService = jwtService;
        this.permissions = permissions;
        this.revocation = revocation;
        this.mapper = mapper;
    }

    @Override
    protected void doFilterInternal(@NonNull HttpServletRequest request,
                                    @NonNull HttpServletResponse response,
                                    @NonNull FilterChain chain) throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")
                && SecurityContextHolder.getContext().getAuthentication() == null) {
            JwtService.Parsed parsed = parse(header.substring(7));
            if (parsed != null) {
                List<GrantedAuthority> authorities;
                try {
                    // Logged out (this token only) -> anonymous.
                    authorities = revocation.isRevoked(parsed.jti()) ? null
                            : permissions.authoritiesFor(parsed.userId(), parsed.issuedAt());
                } catch (RuntimeException e) {
                    log.warn("Session check failed: {}", e.toString());
                    unavailable(response);
                    return;
                }
                // null: deleted or suspended since the token was issued, or the
                // password changed after it was issued -> anonymous (401).
                if (authorities != null) {
                    var auth = new UsernamePasswordAuthenticationToken(parsed.userId().toString(), null, authorities);
                    auth.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                    SecurityContextHolder.getContext().setAuthentication(auth);
                }
            }
        }
        chain.doFilter(request, response);
    }

    /** Null for an invalid, expired or foreign token. */
    private JwtService.Parsed parse(String token) {
        try {
            return jwtService.parse(token);
        } catch (RuntimeException e) {
            return null;
        }
    }

    private void unavailable(HttpServletResponse response) throws IOException {
        response.setStatus(HttpStatus.SERVICE_UNAVAILABLE.value());
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        mapper.writeValue(response.getWriter(), ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE,
                GlobalExceptionHandler.UNAVAILABLE));
    }
}
