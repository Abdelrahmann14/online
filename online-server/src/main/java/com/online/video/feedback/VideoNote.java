package com.online.video.feedback;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/** One of a student's own notes under a video. Private to that student. */
@Getter
@Setter
@Entity
@Table(name = "video_note")
public class VideoNote {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "video_item_id", nullable = false)
    private UUID videoItemId;

    @Column(nullable = false)
    private String body;

    /** Moment of the video the note was written at (null = not pinned). */
    @Column(name = "at_seconds")
    private Integer atSeconds;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();
}
