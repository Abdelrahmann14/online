package com.online.video;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/** Marks a video as completed by a user (distinct from view count). PK is
 *  (user_id, video_item_id) so completing twice is a no-op. */
@Getter
@Setter
@Entity
@Table(name = "video_completion")
@IdClass(VideoCompletion.Key.class)
public class VideoCompletion {

    @Id
    @Column(name = "user_id")
    private UUID userId;

    @Id
    @Column(name = "video_item_id")
    private UUID videoItemId;

    @Column(name = "completed_at", nullable = false)
    private Instant completedAt = Instant.now();

    public static class Key implements Serializable {
        private UUID userId;
        private UUID videoItemId;

        public Key() {}

        public Key(UUID userId, UUID videoItemId) {
            this.userId = userId;
            this.videoItemId = videoItemId;
        }

        @Override
        public boolean equals(Object o) {
            if (this == o) return true;
            if (!(o instanceof Key key)) return false;
            return Objects.equals(userId, key.userId) && Objects.equals(videoItemId, key.videoItemId);
        }

        @Override
        public int hashCode() {
            return Objects.hash(userId, videoItemId);
        }
    }
}
