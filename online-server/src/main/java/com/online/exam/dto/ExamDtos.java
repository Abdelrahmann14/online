package com.online.exam.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class ExamDtos {
    private ExamDtos() {}

    /* ── Admin builder ── */

    public record ChoiceDto(UUID id, String text, boolean is_correct, int sort_order) {}

    public record QuestionDto(UUID id, String text, int points, int sort_order,
                              boolean has_image, Long image_version /* epoch ms or null */,
                              List<ChoiceDto> choices,
                              /* sent back with an edit, so it never overwrites somebody else's */
                              Long version) {}

    /** id: the existing choice this row edits (kept in place, so saved answers
     *  stay linked); null or unknown = a new choice. */
    public record ChoiceInput(UUID id, @NotBlank(message = "نص الاختيار مطلوب") String text, boolean is_correct) {}

    /** text may be blank (image-only question); points default 1, 1..100.
     *  version: the one the edit started from (409 if it changed since); null = not checked. */
    public record QuestionRequest(
            String text,
            Integer points,
            @Valid List<ChoiceInput> choices,
            Long version) {}

    public record Reorder(List<UUID> ordered_ids) {}

    /* ── Student ── */

    public record StudentChoice(UUID id, String text) {}

    public record StudentQuestion(UUID id, String text, int points, boolean has_image, Long image_version,
                                  /* more than one correct choice: multi-select */
                                  boolean multi,
                                  List<StudentChoice> choices) {}

    public record SavedAnswer(UUID question_id, List<UUID> choice_ids) {}

    public record ExamInfo(
            UUID item_id, String name, int duration_minutes, int pass_percentage,
            Integer max_attempts, long attempts_used, boolean can_attempt,
            BigDecimal best_score, boolean locked,
            /* an unfinished, still-valid attempt exists: "start" resumes it */
            boolean resumable,
            /* an earlier video/exam in the lecture isn't done yet */
            boolean blocked,
            int question_count, int total_points, String result_mode, Instant result_at,
            UUID lecture_id,
            /* each_attempt | last_attempt: when the right answers show */
            String answers_mode,
            /* the unfinished attempt is open on another device right now */
            boolean elsewhere) {}

    public record AttemptStart(
            UUID attempt_id, Instant started_at, Instant deadline /* null = untimed */, Instant server_now,
            int duration_minutes,
            /* true when this is an existing in-progress attempt being resumed */
            boolean resumed,
            String exam_name, UUID lecture_id,
            /* in this attempt's random order */
            List<StudentQuestion> questions,
            List<SavedAnswer> saved) {}

    /** Autosave body: the full chosen set for one question (empty = clear). */
    public record AnswerRequest(List<UUID> choice_ids) {}

    public record AnswerInput(UUID question_id, List<UUID> choice_ids) {}

    public record SubmitRequest(List<AnswerInput> answers) {}

    /** Score fields (score_pct, passed, correct, score_points) are null when not result_visible. */
    public record AttemptResult(
            UUID attempt_id, String status, boolean auto_submitted,
            boolean result_visible, Instant result_available_at,
            BigDecimal score_pct, Boolean passed, Integer correct, Integer total,
            BigDecimal score_points, BigDecimal total_points,
            Integer time_spent_seconds, int duration_minutes, int answered,
            UUID exam_item_id, UUID lecture_id,
            /* the attempt's own pass mark, not the exam's current one */
            int pass_percentage,
            /* the review (right answers) can be opened now */
            boolean answers_visible) {}

    public record ReviewChoice(UUID id, String text, boolean is_correct) {}

    public record ReviewQuestion(UUID id, String text, int points, int earned,
                                 boolean has_image, Long image_version, boolean multi,
                                 List<UUID> chosen_ids, List<ReviewChoice> choices) {}

    public record AttemptReview(
            UUID attempt_id, String exam_name, BigDecimal score_pct, Boolean passed,
            BigDecimal score_points, BigDecimal total_points,
            Integer time_spent_seconds, int duration_minutes,
            List<ReviewQuestion> questions) {}

    public record ActiveAttempt(UUID attempt_id, UUID exam_item_id, UUID lecture_id, String exam_name,
                                Instant deadline) {}

    public record QuizResultRow(
            UUID attempt_id, UUID exam_item_id, UUID lecture_id, String exam_name, int attempt_no,
            String status, boolean auto_submitted, Instant submitted_at,
            boolean result_visible, Instant result_available_at,
            BigDecimal score_pct, Boolean passed, BigDecimal score_points, BigDecimal total_points,
            Integer time_spent_seconds, int duration_minutes, Integer pass_percentage, String lecture_name,
            /* the review (right answers) can be opened now */
            boolean answers_visible) {}
}
