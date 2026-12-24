package com.online.exam;

import com.online.exam.repository.QuizAttemptRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * Every 60s: grades timed attempts whose deadline + grace passed while the
 * student was away (closed tab, lost connection). Each one is finalized in its
 * own transaction under the attempt's row lock, so it can't race a manual
 * submit or an autosave. The same finalization also happens lazily whenever
 * the student opens the exam, the results or the review.
 */
@Component
public class AttemptFinalizer {

    private static final Logger log = LoggerFactory.getLogger(AttemptFinalizer.class);

    private final QuizAttemptRepository attempts;
    private final ExamAttemptService service;

    public AttemptFinalizer(QuizAttemptRepository attempts, ExamAttemptService service) {
        this.attempts = attempts;
        this.service = service;
    }

    @Scheduled(fixedDelay = 60_000, initialDelay = 30_000)
    public void sweep() {
        for (UUID id : attempts.findOverdueIds()) {
            try {
                service.finalizeIfOverdue(id);
            } catch (RuntimeException e) {
                log.warn("Could not finalize overdue attempt {}: {}", id, e.getMessage());
            }
        }
    }
}
