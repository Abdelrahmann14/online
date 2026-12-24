package com.online.catalog.course;

import com.online.common.entity.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.util.UUID;

@Getter
@Setter
@Entity
@Table(name = "course")
public class Course extends BaseEntity {

    @Column(nullable = false)
    private String name;

    @Column(name = "grade_id", nullable = false)
    private UUID gradeId;

    @Column(nullable = false)
    private String status = "active";

    @Column(nullable = false)
    private String type = "online";

    private String description;

    /** When the cover image last changed; null = no image. */
    @Column(name = "image_updated_at")
    private java.time.Instant imageUpdatedAt;

    @Column(name = "creator_id")
    private UUID creatorId;

    /** First time students could see it (the bell's «جديد»); never moves after. */
    @Column(name = "published_at")
    private java.time.Instant publishedAt;

    /** Stamp the first publish: called whenever the status may have become active. */
    public void markPublishedIfActive() {
        if (publishedAt == null && "active".equals(getStatus())) publishedAt = java.time.Instant.now();
    }
}
