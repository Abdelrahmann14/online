package com.online.catalog.item;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/** Exam config for a lecture_item of type=exam. Shares the item's id (PK/FK).
 *  Questions/choices builder + attempts are added in Phase 4. */
@Getter
@Setter
@Entity
@Table(name = "exam")
public class Exam {

    @Id
    @Column(name = "lecture_item_id")
    private UUID lectureItemId;

    @Column(nullable = false)
    private String name;

    @Column(name = "duration_minutes", nullable = false)
    private int durationMinutes;

    @Column(name = "pass_percentage", nullable = false)
    private int passPercentage = 50;

    @Column(name = "max_attempts")
    private Integer maxAttempts; // null = unlimited

    /** on_submit | at_time | hidden - when the student may see score + review. */
    @Column(name = "result_mode", nullable = false)
    private String resultMode = "on_submit";

    /** Required when resultMode = at_time. */
    @Column(name = "result_at")
    private Instant resultAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @Version
    private Long version;

    /** Whether a student may see scores/review of this exam at {@code now}. */
    public boolean resultVisibleAt(Instant now) {
        if ("hidden".equals(resultMode)) return false;
        if ("at_time".equals(resultMode)) return resultAt != null && !now.isBefore(resultAt);
        return true;
    }

    /** When results open (at_time only), else null. */
    public Instant resultAvailableAt() {
        return "at_time".equals(resultMode) ? resultAt : null;
    }
}
