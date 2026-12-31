package com.online.common.config;

import com.online.auth.security.JwtAuthEntryPoint;
import com.online.auth.security.JwtAuthenticationFilter;
import jakarta.servlet.DispatcherType;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.access.hierarchicalroles.RoleHierarchy;
import org.springframework.security.access.hierarchicalroles.RoleHierarchyImpl;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.expression.DefaultHttpSecurityExpressionHandler;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.security.web.header.writers.StaticHeadersWriter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;

/**
 * Stateless JWT security. No session, no CSRF (bearer, not cookie). Only auth
 * and health endpoints are public; everything else needs a valid token, and
 * fine-grained access is enforced per-controller with @PreAuthorize.
 */
@Configuration
@EnableMethodSecurity
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtFilter;
    private final JwtAuthEntryPoint entryPoint;
    private final CorsProperties corsProperties;

    public SecurityConfig(JwtAuthenticationFilter jwtFilter, JwtAuthEntryPoint entryPoint,
                          CorsProperties corsProperties) {
        this.jwtFilter = jwtFilter;
        this.entryPoint = entryPoint;
        this.corsProperties = corsProperties;
    }

    @Bean
    SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http
            .csrf(AbstractHttpConfigurer::disable)
            .cors(cors -> cors.configurationSource(corsSource()))
            .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .headers(h -> h
                // Our pages must never be framed (clickjacking). We frame YouTube,
                // not the reverse, so DENY is safe.
                .frameOptions(fo -> fo.deny())
                .referrerPolicy(rp -> rp.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                .httpStrictTransportSecurity(hsts -> hsts.includeSubDomains(true).maxAgeInSeconds(31_536_000))
                .addHeaderWriter(new StaticHeadersWriter(
                    "Permissions-Policy", "geolocation=(), microphone=(), camera=()")))
            .authorizeHttpRequests(auth -> auth
                // The container's own error answer (a malformed address, say) for a
                // request already refused: checked again it would turn into a 401,
                // and a 401 signs the person out in the web app.
                .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                .requestMatchers("/api/auth/login", "/api/auth/logout").permitAll()
                // Public student self-registration (rate-limited, STUDENT role only).
                .requestMatchers("/api/auth/signup", "/api/auth/signup/**").permitAll()
                // "Forgot my password": a code on the account's own number (rate-limited, students only).
                .requestMatchers("/api/auth/reset", "/api/auth/reset/**").permitAll()
                .requestMatchers("/api/health", "/api/health/**").permitAll()
                // Landing-page catalog snapshot (names + counts, read-only).
                .requestMatchers(HttpMethod.GET, "/api/public/**").permitAll()
                .requestMatchers("/actuator/health", "/actuator/health/**").permitAll()
                // Metrics/info leak internals - admins only.
                .requestMatchers("/actuator/**").hasRole("ADMIN")
                .requestMatchers("/swagger-ui.html", "/swagger-ui/**", "/v3/api-docs/**").permitAll()
                .anyRequest().authenticated())
            .exceptionHandling(ex -> ex.authenticationEntryPoint(entryPoint).accessDeniedHandler(entryPoint))
            .addFilterBefore(jwtFilter, UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }

    /** SUPER_ADMIN > ADMIN > ASSISTANT > STUDENT for hasRole checks. */
    @Bean
    RoleHierarchy roleHierarchy() {
        return RoleHierarchyImpl.withDefaultRolePrefix()
                .role("SUPER_ADMIN").implies("ADMIN")
                .role("ADMIN").implies("ASSISTANT")
                .role("ASSISTANT").implies("STUDENT")
                .build();
    }

    /** Wire the role hierarchy into web (URL) authorization expressions. */
    @Bean
    static DefaultHttpSecurityExpressionHandler webExpressionHandler(RoleHierarchy roleHierarchy) {
        DefaultHttpSecurityExpressionHandler handler = new DefaultHttpSecurityExpressionHandler();
        handler.setRoleHierarchy(roleHierarchy);
        return handler;
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }

    private CorsConfigurationSource corsSource() {
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        List<String> origins = corsProperties.allowedOrigins();
        if (!origins.isEmpty()) {
            CorsConfiguration config = new CorsConfiguration();
            config.setAllowedOrigins(origins);
            config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
            config.setAllowedHeaders(List.of("*"));
            // The preflight's answer is kept an hour: without it the browser asks
            // twice for every request of the published site (its own default is 5 s).
            config.setMaxAge(java.time.Duration.ofHours(1));
            // The file name of a download, which a page elsewhere cannot read otherwise.
            config.setExposedHeaders(List.of("Content-Disposition"));
            source.registerCorsConfiguration("/**", config);
        }
        return source;
    }
}
