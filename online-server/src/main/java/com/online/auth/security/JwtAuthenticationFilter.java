package com.online.auth.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.lang.NonNull;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

/**
 * Reads a Bearer token, verifies it, and populates the security context with the
 * user's DB-resolved authorities. A bad or expired token leaves the context
 * empty; the entry point then answers 401. Never throws to the client here.
 */
@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtService jwtService;
    private final PermissionService permissions;
    private final TokenRevocation revocation;

    public JwtAuthenticationFilter(JwtService jwtService, PermissionService permissions, TokenRevocation revocation) {
        this.jwtService = jwtService;
        this.permissions = permissions;
        this.revocation = revocation;
    }

    @Override
    protected void doFilterInternal(@NonNull HttpServletRequest request,
                                    @NonNull HttpServletResponse response,
                                    @NonNull FilterChain chain) throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")
                && SecurityContextHolder.getContext().getAuthentication() == null) {
            String token = header.substring(7);
            try {
                JwtService.Parsed parsed = jwtService.parse(token);
                UUID userId = parsed.userId();
                // Logged out (this token only) -> anonymous.
                List<GrantedAuthority> authorities = revocation.isRevoked(parsed.jti()) ? null
                        : permissions.authoritiesFor(userId, parsed.issuedAt());
                // null: deleted or suspended since the token was issued, or the
                // password changed after it was issued -> anonymous (401).
                if (authorities != null) {
                    var auth = new UsernamePasswordAuthenticationToken(userId.toString(), null, authorities);
                    auth.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                    SecurityContextHolder.getContext().setAuthentication(auth);
                }
            } catch (Exception ignored) {
                // Invalid/expired token -> stay anonymous; entry point yields 401.
            }
        }
        chain.doFilter(request, response);
    }
}
