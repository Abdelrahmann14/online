package com.online.auth.dto;

import java.util.List;
import java.util.UUID;

/**
 * The authenticated user as the client needs it. `permissions` is a flat code
 * array for UI gating ONLY - real enforcement is server-side.
 */
public record AuthUser(
        UUID id,
        String firstName,
        String secondName,
        String email,
        List<String> roles,
        List<String> permissions,
        /* Profile-picture version (epoch ms); null = no picture. */
        Long avatarVersion
) {}
