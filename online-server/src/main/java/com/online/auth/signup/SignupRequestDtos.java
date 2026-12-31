package com.online.auth.signup;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Pattern;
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
            /* What the student was asked to correct; on a waiting request, last time. */
            String reason,
            /* The message about the decision: queued | sent | failed; null = none. */
            String message_status,
            /* not_connected | resting | busy | not_on_whatsapp | refused | failed; null = fine. */
            String message_error
    ) {}

    public record Approve(
            @NotEmpty(message = "اختر طلبًا واحدًا على الأقل")
            @Size(max = 200, message = "الحد الأقصى 200 طلب في المرة الواحدة") List<UUID> ids,
            /* The list they were picked from: pending | rejected; null = either. */
            @Pattern(regexp = "pending|rejected", message = "الحالة غير صالحة") String from) {}

    /** Sent back to the student, who cannot correct what they are not told. */
    public record Reject(
            @NotBlank(message = "اكتب للطالب ما يجب أن يعدّله")
            @Size(max = 300, message = "النص طويل جدًا (300 حرف كحد أقصى)") String reason) {}

    /**
     * @param whatsapp_connected numbers can be checked now
     * @param resting_until      WhatsApp asked the number to rest until then; null = no
     * @param waiting            requests nobody decided on yet
     */
    public record Settings(boolean verify_whatsapp, boolean review_requests, boolean whatsapp_connected,
                           String resting_until, long waiting) {}
}
