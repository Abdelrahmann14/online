package com.online.video;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/** One row per authorized video open. Count per (user, video_item) enforces
 *  max_views. Hot/churny table (fillfactor 90 in V1). */
@Getter
@Setter
@Entity
@Table(name = "video_view")
public class VideoView {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "video_item_id", nullable = false)
    private UUID videoItemId;

    @Column(name = "viewed_at", nullable = false)
    private Instant viewedAt = Instant.now();
}
