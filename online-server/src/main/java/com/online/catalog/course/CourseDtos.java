package com.online.catalog.course;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.UUID;

public final class CourseDtos {
    private CourseDtos() {}

    public record CourseSummary(
            UUID id, String name, UUID grade_id, String grade_label,
            String status, String type, long lecture_count,
            String description, Long image_version) {}

    public record CourseDetail(
            UUID id, String name, UUID grade_id, String grade_label,
            String status, String type, long lecture_count, Instant created_at,
            String description, Long image_version) {}

    public record CourseRequest(
            @NotBlank(message = "اسم الكورس مطلوب") @Size(max = 190, message = "الاسم طويل جداً (190 حرفاً كحد أقصى)") String name,
            @NotNull(message = "الصف مطلوب") UUID grade_id,
            @NotBlank(message = "وصف الكورس مطلوب") @Size(max = 2000, message = "الوصف طويل جداً (2000 حرف كحد أقصى)") String description,
            @Pattern(regexp = "active|inactive", message = "الحالة غير صالحة") String status,
            @Pattern(regexp = "online|center", message = "النوع غير صالح") String type) {}

    public record StatusRequest(
            @NotBlank(message = "الحالة مطلوبة") @Pattern(regexp = "active|inactive", message = "الحالة غير صالحة") String status) {}
}
