package com.online.voucher.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PostLoad;
import jakarta.persistence.PostPersist;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.Setter;
import org.springframework.data.domain.Persistable;

import java.time.Instant;
import java.util.UUID;

@Getter
@Setter
@Entity
@Table(name = "voucher")
public class Voucher implements Persistable<UUID> {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(nullable = false)
    private String code;

    @Column(name = "target_type", nullable = false)
    private String targetType; // grade | offer | lecture (older codes)

    @Column(name = "lecture_id")
    private UUID lectureId;

    @Column(name = "offer_id")
    private UUID offerId;

    @Column(name = "grade_id")
    private UUID gradeId;

    @Column(name = "batch_id")
    private UUID batchId;

    @Column(nullable = false)
    private String status = "unused"; // unused | used | void

    @Column(name = "redeemed_by")
    private UUID redeemedBy;

    @Column(name = "redeemed_at")
    private Instant redeemedAt;

    /** The lecture the code was spent on (grade codes: the student's pick). */
    @Column(name = "used_lecture_id")
    private UUID usedLectureId;

    @Column(name = "created_by")
    private String createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    /**
     * The id is assigned in-process (as in BaseEntity), so without this every
     * save of a new voucher would merge: a SELECT, then the INSERT. New until
     * persisted or loaded; then saves UPDATE.
     */
    @Transient
    @Getter(AccessLevel.NONE)
    @Setter(AccessLevel.NONE)
    private boolean isNew = true;

    @Override
    public boolean isNew() {
        return isNew;
    }

    @PostLoad
    @PostPersist
    void markNotNew() {
        this.isNew = false;
    }
}
