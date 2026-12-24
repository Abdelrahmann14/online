package com.online.exam.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/** One row per CHOSEN choice (multi-select = several rows for a question;
 *  unanswered = no rows). Pre-v2 rows may carry a null choice_id. */
@Getter
@Setter
@Entity
@Table(name = "quiz_answer")
public class QuizAnswer {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(name = "attempt_id", nullable = false)
    private UUID attemptId;

    @Column(name = "question_id", nullable = false)
    private UUID questionId;

    @Column(name = "choice_id")
    private UUID choiceId;

    @Column(name = "answered_at", nullable = false)
    private Instant answeredAt = Instant.now();
}
