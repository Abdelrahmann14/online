package com.online.common.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Public student self-registration. {@code enabled=false} closes the form (the
 * teacher can go back to staff-created accounts without a deploy of code).
 * The per-IP cap stops one machine from mass-creating accounts.
 */
@ConfigurationProperties(prefix = "app.signup")
public record SignupProperties(
        Boolean enabled,
        int perIpMax,
        int windowMinutes
) {
    public SignupProperties {
        if (enabled == null) enabled = true;
        if (perIpMax <= 0) perIpMax = 5;
        if (windowMinutes <= 0) windowMinutes = 60;
    }
}
