package com.online.common.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.List;

/**
 * Browser origins allowed to call this API cross-origin. Empty (the default) is
 * same-origin only - how the Vite dev proxy and any reverse-proxied deploy run.
 */
@ConfigurationProperties(prefix = "app.cors")
public record CorsProperties(List<String> allowedOrigins) {
    public CorsProperties {
        if (allowedOrigins == null) allowedOrigins = List.of();
    }
}
