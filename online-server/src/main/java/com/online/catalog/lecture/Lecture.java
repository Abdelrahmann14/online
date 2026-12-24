package com.online.catalog.lecture;

import com.online.common.entity.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Getter
@Setter
@Entity
@Table(name = "lecture")
public class Lecture extends BaseEntity {

    @Column(name = "course_id", nullable = false)
    private UUID courseId;

    @Column(nullable = false)
    private String name;

    /** Shown to students before they buy; null when staff wrote none. */
    @Column(length = 1000)
    private String description;

    @Column(nullable = false)
    private BigDecimal price = BigDecimal.ZERO;

    @Column(nullable = false)
    private String status = "active";

    /** First time students could see it (the bell's «حصة جديدة»); never moves after. */
    @Column(name = "published_at")
    private Instant publishedAt;

    /** Stamp the first publish: called whenever the status may have become active. */
    public void markPublishedIfActive() {
        if (publishedAt == null && "active".equals(getStatus())) publishedAt = Instant.now();
    }
}
