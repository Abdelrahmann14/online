package com.online.center;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

public final class CenterDtos {

    private CenterDtos() {}

    // ── centers ─────────────────────────────────────────────────────────────

    public record CenterBody(
            @NotBlank(message = "اسم السنتر مطلوب")
            @Size(max = 80, message = "الاسم طويل جدًا (80 حرفًا كحد أقصى)") String name,
            @NotBlank(message = "العنوان مطلوب")
            @Size(max = 200, message = "العنوان طويل جدًا (200 حرف كحد أقصى)") String address,
            @NotBlank(message = "رابط الموقع مطلوب")
            @Size(max = 4000, message = "الرابط طويل جدًا") String map_url,
            @NotNull(message = "حدّد هل السنتر ظاهر") Boolean active,
            /** The center as the form was opened on, so a colleague's newer edit is not undone unseen. */
            CenterFields seen) {}

    public record CenterFields(String name, String address, String map_url, boolean active) {
        static CenterFields of(Center c) {
            return new CenterFields(c.getName(), c.getAddress(), c.getMapUrl(), c.isActive());
        }
    }

    public record ActiveBody(@NotNull(message = "حدّد هل السنتر ظاهر") Boolean active) {}

    /** `was`: the order the caller was looking at. */
    public record ReorderBody(@NotNull(message = "الترتيب مطلوب") List<UUID> ids, List<UUID> was) {}

    /** What the dashboard sees; `times`: how many times the schedule has there. */
    public record CenterAdmin(UUID id, String name, String address, String map_url, boolean active,
                              Long photo_version, long times) {
        static CenterAdmin of(Center c, long times) {
            return new CenterAdmin(c.getId(), c.getName(), c.getAddress(), c.getMapUrl(), c.isActive(), version(c), times);
        }
    }

    // ── schedule ────────────────────────────────────────────────────────────

    /** Days: 0 = Saturday ... 6 = Friday. Times: minutes after midnight. */
    public record TimeBody(
            @NotNull(message = "اختر السنتر") UUID center_id,
            @NotNull(message = "اختر الصف") UUID grade_id,
            @NotEmpty(message = "اختر يومًا واحدًا على الأقل")
            List<@NotNull(message = "اليوم غير صالح") @Min(value = 0, message = "اليوم غير صالح")
                 @Max(value = 6, message = "اليوم غير صالح") Integer> days,
            @NotNull(message = "حدّد وقت البداية")
            @Min(value = 0, message = "وقت البداية غير صالح") @Max(value = 1439, message = "وقت البداية غير صالح") Integer start,
            @NotNull(message = "حدّد وقت النهاية")
            @Min(value = 1, message = "وقت النهاية غير صالح") @Max(value = 1440, message = "وقت النهاية غير صالح") Integer end,
            @Size(max = 60, message = "الملاحظة طويلة جدًا (60 حرفًا كحد أقصى)") String note,
            TimeFields seen) {}

    public record TimeFields(UUID center_id, UUID grade_id, List<Integer> days, int start, int end, String note) {
        static TimeFields of(CenterTime t) {
            return new TimeFields(t.getCenterId(), t.getGradeId(), t.dayList(), t.getStartMinute(), t.getEndMinute(), t.getNote());
        }
    }

    public record TimeAdmin(UUID id, UUID center_id, String center, UUID grade_id, String grade,
                            List<Integer> days, int start, int end, String note) {}

    // ── landing page ────────────────────────────────────────────────────────

    /** A visible center with its times, in the order of the grades. */
    public record PublicCenter(UUID id, String name, String address, String map_url, Long photo_version,
                               List<PublicTime> times) {}

    /** `grade_order`: place of the grade on the platform, for the filter's buttons. */
    public record PublicTime(UUID id, String grade, int grade_order, List<Integer> days, int start, int end, String note) {}

    static Long version(Center c) {
        return c.getPhotoUpdatedAt() == null ? null : c.getPhotoUpdatedAt().toEpochMilli();
    }
}
