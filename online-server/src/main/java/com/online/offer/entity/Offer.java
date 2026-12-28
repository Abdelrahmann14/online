package com.online.offer.entity;

import com.online.common.entity.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.util.UUID;

/** A bundle sold as one purchasable unit. A buyer owns the offer itself: they
 *  see whatever lectures are in it at the time (see OfferAccess). */
@Getter
@Setter
@Entity
@Table(name = "offer")
public class Offer extends BaseEntity {

    @Column(nullable = false)
    private String name;

    private String brief;

    @Column(name = "grade_id", nullable = false)
    private UUID gradeId;

    @Column(nullable = false)
    private BigDecimal price = BigDecimal.ZERO;

    private BigDecimal discount;

    @Column(nullable = false)
    private String slug;

    @Column(nullable = false)
    private String status = "active";

    /** Cover picture version (cache buster); null = no picture. */
    @Column(name = "image_updated_at")
    private java.time.Instant imageUpdatedAt;

    /** First time students could see it (the bell's «جديد»); never moves after. */
    @Column(name = "published_at")
    private java.time.Instant publishedAt;

    /** Stamp the first publish: called whenever the status may have become active. */
    public void markPublishedIfActive() {
        if (publishedAt == null && "active".equals(getStatus())) publishedAt = java.time.Instant.now();
    }
}
