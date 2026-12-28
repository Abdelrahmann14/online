package com.online.team;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class TeamDtos {

    private TeamDtos() {}

    public record MemberBody(
            @NotBlank(message = "الاسم مطلوب")
            @Size(max = 80, message = "الاسم طويل جدًا (80 حرفًا كحد أقصى)") String name,
            @Size(max = 60, message = "الدور طويل جدًا (60 حرفًا كحد أقصى)") String job,
            @NotBlank(message = "الوصف مطلوب")
            @Size(max = 400, message = "الوصف طويل جدًا (400 حرف كحد أقصى)") String bio,
            @NotNull(message = "حدّد هل الشخص ظاهر") Boolean active,
            /** The person as the form was opened on, so a colleague's newer edit is not undone unseen. */
            Seen seen
    ) {}

    public record Seen(String name, String job, String bio, boolean active) {}

    public record ActiveBody(@NotNull(message = "حدّد هل الشخص ظاهر") Boolean active) {}

    /** `was`: the order the caller was looking at. */
    public record ReorderBody(@NotNull(message = "الترتيب مطلوب") List<UUID> ids, List<UUID> was) {}

    /** What the dashboard sees. */
    public record MemberAdmin(UUID id, String name, String job, String bio, boolean active, Long photo_version) {
        static MemberAdmin of(TeamMember m) {
            return new MemberAdmin(m.getId(), m.getName(), m.getJob(), m.getBio(), m.isActive(), version(m));
        }
    }

    /** What the landing page sees. */
    public record PublicMember(UUID id, String name, String job, String bio, long photo_version) {
        static PublicMember of(TeamMember m) {
            return new PublicMember(m.getId(), m.getName(), m.getJob(), m.getBio(), version(m));
        }
    }

    private static Long version(TeamMember m) {
        Instant at = m.getPhotoUpdatedAt();
        return at == null ? null : at.toEpochMilli();
    }
}
