package com.online.common.config;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/**
 * JWT settings. {@code @Validated} fails startup if the secret is missing or
 * weak - a boot-time refusal is far safer than signing tokens with a guessable
 * key discovered in production.
 */
@Validated
@ConfigurationProperties(prefix = "app.jwt")
public record JwtProperties(
        @NotBlank @Size(min = 32, message = "JWT secret must be at least 32 characters")
        // The example in .env.example is long enough, and public: anyone could sign tokens with it.
        @Pattern(regexp = "(?!change-me).*", message = "JWT secret is still the example: generate a random one")
        String secret,
        @Min(1) long ttlHours
) {}
