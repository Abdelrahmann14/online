package com.online.catalog.lecture;

import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.UUID;

public final class LectureDtos {
    private LectureDtos() {}

    public record LectureDto(
            UUID id, UUID course_id, String name, String description, BigDecimal price, String status, long item_count) {}

    public record LectureRequest(
            @NotBlank(message = "اسم المحاضرة مطلوب") @Size(max = 190, message = "الاسم طويل جداً (190 حرفاً كحد أقصى)") String name,
            /* optional; on update null keeps the current text, blank clears it */
            @Size(max = 1000, message = "الوصف طويل جداً (1000 حرف كحد أقصى)") String description,
            @NotNull(message = "السعر مطلوب") @PositiveOrZero(message = "السعر غير صالح")
            @Digits(integer = 8, fraction = 2, message = "السعر غير صالح (رقمان بعد العلامة العشرية كحد أقصى)") BigDecimal price,
            @Pattern(regexp = "active|inactive", message = "الحالة غير صالحة") String status) {}

    public record StatusRequest(
            @NotBlank(message = "الحالة مطلوبة") @Pattern(regexp = "active|inactive", message = "الحالة غير صالحة") String status) {}
}
