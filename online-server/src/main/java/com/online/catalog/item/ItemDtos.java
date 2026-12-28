package com.online.catalog.item;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class ItemDtos {
    private ItemDtos() {}

    public record VideoDto(String title, String description, String external_ref,
                           Integer duration_seconds, Integer max_views) {}

    public record ExamDto(String name, Integer duration_minutes, Integer pass_percentage, Integer max_attempts,
                          String result_mode, Instant result_at, String answers_mode) {}

    /** published: visible to students (V33); question_count: exams only (0 for
     *  videos), those students can be asked (text or picture). */
    public record ItemDto(UUID id, String type, int sort_order, VideoDto video, ExamDto exam,
                          boolean published, Instant published_at, long question_count) {}

    public record VideoInput(
            @jakarta.validation.constraints.Size(max = 190, message = "عنوان الفيديو طويل جداً (190 حرفاً كحد أقصى)") String title,
            @jakarta.validation.constraints.Size(max = 5000, message = "الوصف طويل جداً") String description,
            String external_ref,
                             Integer duration_seconds, Integer max_views) {}

    /** result_mode: on_submit (default) | at_time (needs result_at, ISO instant) | hidden.
     *  answers_mode: each_attempt (default) | last_attempt (needs max_attempts): when right answers show. */
    public record ExamInput(
            @jakarta.validation.constraints.Size(max = 190, message = "اسم الامتحان طويل جداً (190 حرفاً كحد أقصى)") String name,
            @jakarta.validation.constraints.PositiveOrZero(message = "مدة الامتحان لا تكون سالبة (0 = بدون وقت محدد)") Integer duration_minutes, Integer pass_percentage, Integer max_attempts,
                            String result_mode, Instant result_at, String answers_mode) {}

    public record CreateItem(
            @NotBlank(message = "نوع العنصر مطلوب") @Pattern(regexp = "video|exam", message = "نوع العنصر غير صالح") String type,
            @jakarta.validation.Valid VideoInput video,
            @jakarta.validation.Valid ExamInput exam,
            /* videos only: false = save as a draft. Exams always start as drafts. */
            Boolean published) {}

    public record UpdateItem(@jakarta.validation.Valid VideoInput video, @jakarta.validation.Valid ExamInput exam) {}

    public record Reorder(List<UUID> ordered_ids) {}

    public record SetPublished(@jakarta.validation.constraints.NotNull(message = "حدّد حالة النشر") Boolean published) {}
}
