package com.online.video;

import com.online.enrollment.EnrollmentRepository;
import com.online.exam.repository.QuizAttemptRepository;
import com.online.video.VideoDtos.StudentStats;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.UUID;

/** Student self stats: completed videos/exams, average score, enrolled lectures. */
@RestController
@RequestMapping("/api/stats")
public class StatsController {

    private final VideoCompletionRepository completions;
    private final EnrollmentRepository enrollments;
    private final QuizAttemptRepository attempts;

    public StatsController(VideoCompletionRepository completions, EnrollmentRepository enrollments,
                           QuizAttemptRepository attempts) {
        this.completions = completions;
        this.enrollments = enrollments;
        this.attempts = attempts;
    }

    @GetMapping
    @Transactional(readOnly = true)
    public StudentStats me(@AuthenticationPrincipal String userId) {
        UUID id = UUID.fromString(userId);
        long completedVideos = completions.countByUserId(id);
        long completedExams = attempts.countCompletedExams(id);
        Double avg = attempts.averageVisibleScore(id, java.time.Instant.now());
        Double average = avg == null ? null : BigDecimal.valueOf(avg).setScale(1, RoundingMode.HALF_UP).doubleValue();
        long enrolled = enrollments.countByUserIdAndStatus(id, "active");
        return new StudentStats(completedVideos, completedExams, average, enrolled);
    }
}
