package com.online.topstudent;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

public final class TopStudentDtos {

    private TopStudentDtos() {}

    /** null = leave it as it is: one person may be renaming while another hides. */
    public record StudentChange(
            @Size(max = 80, message = "الاسم طويل جدًا (80 حرفًا كحد أقصى)") String name,
            Boolean active) {}

    public record VisibleBody(@NotNull(message = "حدّد هل القسم ظاهر") Boolean visible) {}

    /** What the dashboard sees: the switch, and everyone, hidden or not. */
    public record SectionAdmin(boolean visible, List<StudentAdmin> students) {}

    public record StudentAdmin(UUID id, String name, boolean active, long photo_version) {
        static StudentAdmin of(TopStudent s) {
            return new StudentAdmin(s.getId(), s.getName(), s.isActive(), s.getPhotoUpdatedAt().toEpochMilli());
        }
    }

    /** What the landing page sees. */
    public record PublicStudent(UUID id, String name, long photo_version) {
        static PublicStudent of(TopStudent s) {
            return new PublicStudent(s.getId(), s.getName(), s.getPhotoUpdatedAt().toEpochMilli());
        }
    }
}
