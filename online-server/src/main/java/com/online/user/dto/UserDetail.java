package com.online.user.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record UserDetail(
        UUID id,
        String first_name,
        String second_name,
        String email,
        String phone,
        String gender,
        UUID grade_id,
        String grade_label,
        String status,
        List<String> roles,
        List<String> direct_permissions,
        Instant created_at,
        String signup_source,
        /* The teacher's signup fields with this member's answers, in form order. */
        List<com.online.signupform.SignupFieldDtos.ExtraField> extra_fields,
        /* Profile-picture version (epoch ms); null = no picture. */
        Long avatar_version,
        /* The phone answered with the code sent to it on WhatsApp. */
        boolean phone_verified
) {}
