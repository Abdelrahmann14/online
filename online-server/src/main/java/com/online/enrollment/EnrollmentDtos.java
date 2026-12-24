package com.online.enrollment;

import jakarta.validation.constraints.NotNull;

import java.time.Instant;
import java.util.UUID;

public final class EnrollmentDtos {
    private EnrollmentDtos() {}

    public record LectureStudent(
            UUID user_id, String first_name, String second_name, String email,
            String source, Instant created_at) {}

    public record MemberLecture(
            UUID enrollment_id, UUID lecture_id, String lecture_name, String course_name,
            String source, String status, Instant created_at) {}

    public record ManualEnroll(
            @NotNull(message = "الطالب مطلوب") UUID user_id,
            @NotNull(message = "المحاضرة مطلوبة") UUID lecture_id) {}
}
