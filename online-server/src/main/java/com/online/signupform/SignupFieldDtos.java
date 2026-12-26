package com.online.signupform;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

public final class SignupFieldDtos {
    private SignupFieldDtos() {}

    public static final String TYPES =
            "text|textarea|number|phone|email|date|select|radio|multiselect|checkbox";

    /** A field as the public form renders it. */
    public record FieldView(
            UUID id,
            String key,
            String label,
            String type,
            String placeholder,
            String help_text,
            List<String> options,
            Integer min_value,
            Integer max_value,
            boolean required
    ) {}

    /** A field as the teacher manages it (adds visibility + usage). */
    public record FieldAdmin(
            UUID id,
            String key,
            String label,
            String type,
            String placeholder,
            String help_text,
            List<String> options,
            Integer min_value,
            Integer max_value,
            boolean required,
            boolean enabled,
            int sort_order,
            long answer_count
    ) {}

    public record FieldBody(
            @NotBlank(message = "اسم الحقل مطلوب")
            @Size(max = 120, message = "اسم الحقل طويل جداً (120 حرفاً كحد أقصى)") String label,
            @NotBlank(message = "اختر نوع الحقل")
            @Pattern(regexp = TYPES, message = "نوع الحقل غير صالح") String type,
            @Size(max = 190, message = "النص الإرشادي طويل جداً (190 حرفاً كحد أقصى)") String placeholder,
            @Size(max = 300, message = "التوضيح طويل جداً (300 حرف كحد أقصى)") String help_text,
            List<String> options,
            Integer min_value,
            Integer max_value,
            @NotNull(message = "حدّد هل الحقل إجباري") Boolean required,
            @NotNull(message = "حدّد هل الحقل ظاهر") Boolean enabled
    ) {}

    public record EnabledBody(@NotNull(message = "حدّد هل الحقل ظاهر") Boolean enabled) {}

    public record ReorderBody(@NotNull(message = "الترتيب مطلوب") List<UUID> ids) {}

    /**
     * One signup field on a member's profile: the field definition (so the
     * admin / student can edit it with the same input), the raw value
     * (string, list for multiselect, boolean for checkbox, or null) and a
     * ready-to-read display string.
     */
    public record ExtraField(FieldView field, Object value, String display) {}

    /** One answer as a readable line. */
    public record Answer(String label, String value) {}
}
