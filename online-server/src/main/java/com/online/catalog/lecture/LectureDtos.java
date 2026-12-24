package com.online.catalog.lecture;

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
            UUID id, UUID course_id, String name, BigDecimal price, String status, long item_count) {}

    public record LectureRequest(
            @NotBlank(message = "اسم المحاضرة مطلوب") @Size(max = 190, message = "الاسم طويل جداً (190 حرفاً كحد أقصى)") String name,
            @NotNull(message = "السعر مطلوب") @PositiveOrZero(message = "السعر غير صالح") BigDecimal price,
            @Pattern(regexp = "active|inactive", message = "الحالة غير صالحة") String status) {}

    public record StatusRequest(
            @NotBlank(message = "الحالة مطلوبة") @Pattern(regexp = "active|inactive", message = "الحالة غير صالحة") String status) {}
}
