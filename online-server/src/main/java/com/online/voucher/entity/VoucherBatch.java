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

/** Records one generation run. */
@Getter
@Setter
@Entity
@Table(name = "voucher_batch")
public class VoucherBatch implements Persistable<UUID> {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(name = "target_type", nullable = false)
    private String targetType;

    @Column(name = "lecture_id")
    private UUID lectureId;

    @Column(name = "offer_id")
    private UUID offerId;

    @Column(name = "grade_id")
    private UUID gradeId;

    @Column(nullable = false)
    private int amount;

    @Column(name = "created_by")
    private String createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    /** In-process id: new until persisted or loaded, so a save is a plain INSERT (see Voucher). */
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
