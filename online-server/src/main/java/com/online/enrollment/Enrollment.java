package com.online.enrollment;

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

/** Access grant: a user may use a lecture. Created by redeem/offer (Phase 5);
 *  read here from Phase 2 to compute locked state. */
@Getter
@Setter
@Entity
@Table(name = "enrollment")
public class Enrollment implements Persistable<UUID> {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "lecture_id", nullable = false)
    private UUID lectureId;

    @Column(nullable = false)
    private String source;

    @Column(name = "voucher_id")
    private UUID voucherId;

    @Column(nullable = false)
    private String status = "active";

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    /**
     * The id is assigned in-process (as in BaseEntity), so without this every
     * save of a new grant would merge: a SELECT, then the INSERT. New until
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
