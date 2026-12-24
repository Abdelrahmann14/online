package com.online.user.dto;

import java.util.List;
import java.util.UUID;

public record UserSummary(
        UUID id,
        String first_name,
        String second_name,
        String email,
        String phone,
        UUID grade_id,
        String grade_label,
        String status,
        List<String> roles,
        String signup_source,
        java.time.Instant created_at,
        /* Short stable member number (1, 2, 3...) shown to staff. */
        Long user_no
) {}
