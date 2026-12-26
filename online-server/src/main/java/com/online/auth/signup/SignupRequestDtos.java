package com.online.auth.signup;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

import com.online.signupform.SignupFieldDtos.Answer;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class SignupRequestDtos {
    private SignupRequestDtos() {}

    public record RequestRow(
            UUID id,
            String name,
            String email,
            String phone,
            /* The number answered with the code sent to it. */
            boolean phone_verified,
            String gender,
            String grade_label,
            List<Answer> answers,
            Instant created_at,
            Instant decided_at,
            String decided_by,
            String reason,
            /* The approval message: queued | sent | failed; null = none. */
            String message_status,
            /* not_connected | not_on_whatsapp | refused | failed; null = fine. */
            String message_error
    ) {}

    public record Approve(
            @NotEmpty(message = "اختر طلبًا واحدًا على الأقل")
            @Size(max = 200, message = "الحد الأقصى 200 طلب في المرة الواحدة") List<UUID> ids) {}

    public record Reject(@Size(max = 300, message = "السبب طويل جدًا (300 حرف كحد أقصى)") String reason) {}

    /** {@code waiting}: requests nobody decided on yet. */
    public record Settings(boolean verify_whatsapp, boolean review_requests, boolean whatsapp_connected, long waiting) {}
}
