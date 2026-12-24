package com.online.video.feedback;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.UUID;

public final class FeedbackDtos {
    private FeedbackDtos() {}

    public record NoteRequest(
            @NotBlank(message = "اكتب الملاحظة أولًا") @Size(max = 2000, message = "الملاحظة طويلة جداً (2000 حرف كحد أقصى)") String body,
            @Min(value = 0, message = "توقيت غير صالح") Integer at_seconds) {}

    public record Note(UUID id, String body, Integer at_seconds, Instant created_at, Instant updated_at) {}

    public record CommentRequest(
            @NotBlank(message = "اكتب سؤالك أولًا") @Size(max = 2000, message = "الرسالة طويلة جداً (2000 حرف كحد أقصى)") String body,
            @Min(value = 0, message = "توقيت غير صالح") Integer at_seconds) {}

    /**
     * One message. author_avatar is the author's picture version (null = no
     * picture); the bytes come from /api/comments/avatar/{author_id}.
     */
    public record Comment(UUID id, boolean from_staff, UUID author_id, String author_name, Long author_avatar,
                          String body, Integer at_seconds, Instant created_at) {}

    /** A staff reply to the signed-in student, for the header bell. */
    public record MyReply(UUID id, UUID lecture_id, String lecture_name, UUID video_item_id, String video_title,
                          UUID author_id, String author_name, Long author_avatar,
                          String body, Instant created_at, boolean read) {}

    public record MyReplies(long unread, java.util.List<MyReply> items) {}

    public record UnreadCount(long count) {}

    /** One student's thread on one video, as the staff inbox lists it. */
    public record Thread(UUID student_id, String student_name, String student_phone,
                         UUID video_item_id, String video_title,
                         UUID lecture_id, String lecture_name, String course_name,
                         String last_body, boolean last_from_staff, Instant last_at,
                         long unread, long total) {}
}
