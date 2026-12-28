package com.online.offer;

import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public final class OfferDtos {
    private OfferDtos() {}

    public record OfferSummary(
            UUID id, String name, UUID grade_id, String grade_label, BigDecimal price,
            BigDecimal discount, String slug, String status, long lecture_count,
            long codes_total, long codes_unused, long buyers, Long image_version) {}

    public record OfferDetail(
            UUID id, String name, String brief, UUID grade_id, String grade_label, BigDecimal price,
            BigDecimal discount, String slug, String status, List<UUID> lecture_ids, Long image_version) {}

    public record OfferRequest(
            @NotBlank(message = "اسم العرض مطلوب")
            @jakarta.validation.constraints.Size(max = 190, message = "اسم العرض طويل جداً (190 حرفاً كحد أقصى)") String name,
            @jakarta.validation.constraints.Size(max = 2000, message = "وصف العرض طويل جداً (2000 حرف كحد أقصى)") String brief,
            @NotNull(message = "الصف مطلوب") UUID grade_id,
            @NotNull(message = "السعر مطلوب") @PositiveOrZero(message = "السعر غير صالح")
            @Digits(integer = 8, fraction = 2, message = "السعر غير صالح") BigDecimal price,
            @PositiveOrZero(message = "الخصم غير صالح")
            @Digits(integer = 8, fraction = 2, message = "الخصم غير صالح") BigDecimal discount,
            @jakarta.validation.constraints.Size(max = 190, message = "الرابط طويل جداً") String slug,
            @Pattern(regexp = "active|inactive", message = "الحالة غير صالحة") String status,
            @jakarta.validation.constraints.Size(max = 1000, message = "عدد المحاضرات أكبر من المسموح") List<UUID> lecture_ids) {}
}
