package com.online.common.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Login brute-force limits: maxAttempts per account+IP (single-account
 * hammering), perIpMaxAttempts per IP (password spray) and per account (see
 * LoginRateLimiter). Counted in memory, so per instance.
 */
@ConfigurationProperties(prefix = "app.security.login")
public record LoginSecurityProperties(
        int maxAttempts,
        int perIpMaxAttempts,
        int windowMinutes,
        int lockMinutes
) {
    public LoginSecurityProperties {
        if (maxAttempts <= 0) maxAttempts = 5;
        if (perIpMaxAttempts <= 0) perIpMaxAttempts = 20;
        if (windowMinutes <= 0) windowMinutes = 15;
        if (lockMinutes <= 0) lockMinutes = 15;
    }
}
