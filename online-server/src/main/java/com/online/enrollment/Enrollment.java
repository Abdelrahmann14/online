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

/** Access grant: a user may use a lecture. Made by a code, an offer, a free
 *  "buy" or staff; every access check (content, videos, exams, files) reads it. */
@Getter
@Setter
@Entity
@Table(name = "enrollment")
public class Enrollment implements Persistable<UUID> {

    /** revoked_by of a lecture that left an offer its buyers had it from (see OfferAccess): no one took it from this student. */
    public static final String OFFER_ACTOR = "system:offer";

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

    /** The staff member who gave it by hand (null: a code, or a free lecture the student took). */
    @Column(name = "granted_by")
    private String grantedBy;

    /** Who last took it back, and when; kept when it is given again. */
    @Column(name = "revoked_by")
    private String revokedBy;

    @Column(name = "revoked_at")
    private Instant revokedAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    /** Closed because it left the offer, not by staff: the student may open it again on their own (free, or with a code). */
    public boolean closedByOffer() {
        return "revoked".equals(status) && OFFER_ACTOR.equals(revokedBy);
    }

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
