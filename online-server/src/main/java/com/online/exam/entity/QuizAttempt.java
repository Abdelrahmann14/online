package com.online.exam.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Getter
@Setter
@Entity
@Table(name = "quiz_attempt")
public class QuizAttempt {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "exam_item_id", nullable = false)
    private UUID examItemId;

    @Column(name = "attempt_no", nullable = false)
    private int attemptNo;

    @Column(nullable = false)
    private String status; // in_progress | submitted | expired (time ran out -> auto-submitted, graded)

    @Column(name = "started_at", nullable = false)
    private Instant startedAt = Instant.now();

    @Column(name = "submitted_at")
    private Instant submittedAt;

    @Column(name = "score_pct")
    private BigDecimal scorePct;

    private Boolean passed;

    /** Random question order for this attempt; null on pre-v2 rows (-> sort_order). */
    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "question_order", columnDefinition = "uuid[]")
    private UUID[] questionOrder;

    @Column(name = "score_points")
    private BigDecimal scorePoints;

    @Column(name = "total_points")
    private BigDecimal totalPoints;

    @Column(name = "correct_count")
    private Integer correctCount;

    @Column(name = "total_count")
    private Integer totalCount;

    @Column(name = "time_spent_seconds")
    private Integer timeSpentSeconds;

    @Column(name = "auto_submitted", nullable = false)
    private boolean autoSubmitted;

    /** The sign-in this attempt is open with, and when its page was last heard
     *  from (V48). Set as the attempt starts; after that only by
     *  QuizAttemptRepository.holdDevice, never by saving the entity. */
    @Column(name = "device_key", updatable = false)
    private String deviceKey;

    @Column(name = "device_seen_at", updatable = false)
    private Instant deviceSeenAt;

    /** The exam as it was when the attempt started (V34). Grading, the timer and
     *  review read this, never the live exam. Null only on rows a migration missed. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "snapshot", columnDefinition = "jsonb")
    private com.online.exam.ExamSnapshot snapshot;
}
