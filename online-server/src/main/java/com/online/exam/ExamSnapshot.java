package com.online.exam;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.online.catalog.item.Exam;
import com.online.exam.entity.Choice;
import com.online.exam.entity.Question;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Everything an attempt is timed, graded and reviewed against, frozen when the
 * attempt starts (quiz_attempt.snapshot, V34). Teacher edits after that -
 * question text, choices, which are correct, points, deleted questions, pass
 * percentage, duration - only reach attempts started later.
 * <p>
 * Questions are in the attempt's (random) order. Component names are the JSON
 * keys, so they stay snake_case.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record ExamSnapshot(int duration_minutes, int pass_percentage, List<SnapQuestion> questions) {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record SnapQuestion(UUID id, String text, int points, Long image_version, List<SnapChoice> choices) {

        /** More than one correct choice: the student may pick several. */
        public boolean multi() {
            return choices.stream().filter(SnapChoice::correct).count() > 1;
        }

        Set<UUID> correctIds() {
            return choices.stream().filter(SnapChoice::correct).map(SnapChoice::id).collect(Collectors.toSet());
        }

        Set<UUID> choiceIds() {
            return choices.stream().map(SnapChoice::id).collect(Collectors.toSet());
        }

        /** Correct only when the chosen set equals the (non-empty) set of correct choices. */
        public boolean correct(Set<UUID> chosen) {
            Set<UUID> right = correctIds();
            return !right.isEmpty() && chosen != null && right.equals(chosen);
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record SnapChoice(UUID id, String text, boolean correct) {}

    /** Freezes the exam as it is now; {@code ordered} = the questions in the attempt's order. */
    public static ExamSnapshot of(Exam exam, List<Question> ordered, Map<UUID, List<Choice>> choicesByQuestion) {
        List<SnapQuestion> qs = ordered.stream().map(q -> new SnapQuestion(
                q.getId(),
                q.getText() == null ? "" : q.getText(),
                q.getPoints(),
                q.getImageUpdatedAt() == null ? null : q.getImageUpdatedAt().toEpochMilli(),
                choicesByQuestion.getOrDefault(q.getId(), List.of()).stream()
                        .map(c -> new SnapChoice(c.getId(), c.getText(), c.isCorrect()))
                        .toList()))
                .toList();
        return new ExamSnapshot(exam.getDurationMinutes(), exam.getPassPercentage(), qs);
    }

    public Map<UUID, SnapQuestion> byId() {
        Map<UUID, SnapQuestion> out = new LinkedHashMap<>();
        questions.forEach(q -> out.put(q.id(), q));
        return out;
    }

    public int totalPoints() {
        return questions.stream().mapToInt(SnapQuestion::points).sum();
    }

    /** The grade of a set of answers (question id -> chosen choice ids). */
    public record Grade(int correct, int earned, int totalPoints, BigDecimal pct, boolean passed) {}

    public Grade grade(Map<UUID, Set<UUID>> chosen) {
        int correct = 0;
        int earned = 0;
        for (SnapQuestion q : questions) {
            if (q.correct(chosen.get(q.id()))) {
                correct++;
                earned += q.points();
            }
        }
        int total = totalPoints();
        BigDecimal pct = total == 0 ? BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.valueOf(earned).multiply(BigDecimal.valueOf(100))
                    .divide(BigDecimal.valueOf(total), 2, RoundingMode.HALF_UP);
        return new Grade(correct, earned, total, pct, pct.compareTo(BigDecimal.valueOf(pass_percentage)) >= 0);
    }
}
