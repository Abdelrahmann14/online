package com.online.common.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Request size bound for everything that is not a file upload (multipart has
 * its own spring.servlet.multipart limits). Applied by RequestLimitsConfig.
 */
@ConfigurationProperties(prefix = "app.limits")
public record LimitsProperties(long maxRequestBytes) {
    public LimitsProperties {
        if (maxRequestBytes <= 0) maxRequestBytes = 2L * 1024 * 1024;
    }
}
