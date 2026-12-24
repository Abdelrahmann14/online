package com.online.voucher;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class VoucherDtos {
    private VoucherDtos() {}

    public record GenerateRequest(
            @NotNull(message = "نوع الكود مطلوب") @Pattern(regexp = "lecture|offer|grade", message = "نوع الكود غير صالح") String target_type,
            UUID lecture_id,
            UUID offer_id,
            UUID grade_id,
            @Min(value = 1, message = "العدد 1 على الأقل") @Max(value = 1000, message = "العدد الأقصى 1000") int amount) {}

    public record GenerateResult(UUID batch_id, String target_type, int amount, List<String> codes) {}

    public record BatchSummary(
            UUID id, String target_type, UUID lecture_id, UUID offer_id, UUID grade_id,
            int amount, long used, long voided, Instant created_at) {}

    public record VoucherRow(String code, String status, Instant redeemed_at) {}

    /** One code generator: a staff id (or "system:birthday") with a display name. */
    public record CodeCreator(String id, String name, long codes) {}

    public record RedeemRequest(String code) {}

    /** offer_name: the offer an offer code opened (null for other codes). */
    public record RedeemResult(String target_type, int enrolled_lectures, String offer_name) {
        public RedeemResult(String target_type, int enrolled_lectures) {
            this(target_type, enrolled_lectures, null);
        }
    }

    /** A paid online lecture a grade code can open for this student. */
    public record BuyableLecture(UUID id, String name, java.math.BigDecimal price, UUID course_id, String course_name) {}

    /**
     * A valid, unused code checked WITHOUT spending it. Grade codes list the
     * lectures the student may pick; lecture/offer codes redeem straight away.
     */
    public record CheckResult(String target_type, UUID grade_id, String grade_name, List<BuyableLecture> lectures) {}

    /** One code's whole story: generated (who/when) → used (who/when/on what). */
    public record VoucherAudit(
            UUID id, String code, String status, String target_type, UUID batch_id,
            String grade_name,
            String created_by_name, Instant created_at,
            UUID redeemed_by, String redeemed_by_name, String redeemed_by_phone, Instant redeemed_at,
            String lecture_name, String course_name, String offer_name,
            Instant voided_at, String voided_by_name) {}

    /** «إيقاف الكل»: the history's filters (status is forced to unused) + the count the confirm showed. */
    public record VoidFilter(String q, UUID grade_id, String created_by, UUID offer_id, UUID batch_id,
                             java.time.LocalDate from, java.time.LocalDate to, Long expected) {}

    public record VoidResult(int voided) {}
}
