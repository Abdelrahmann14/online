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

/** Video detail for a lecture_item of type=video. Shares the item's id (PK/FK).
 *  Playback accounting (views/completion) is added in Phase 3. */
@Getter
@Setter
@Entity
@Table(name = "video")
public class Video {

    @Id
    @Column(name = "lecture_item_id")
    private UUID lectureItemId;

    @Column(nullable = false)
    private String title;

    private String description;

    @Column(nullable = false)
    private String provider = "youtube";

    @Column(name = "external_ref", nullable = false)
    private String externalRef;

    @Column(name = "duration_seconds")
    private Integer durationSeconds;

    @Column(name = "max_views")
    private Integer maxViews; // null = unlimited

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @Version
    private Long version;
}
