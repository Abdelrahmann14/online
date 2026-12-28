package com.online.video;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface VideoViewRepository extends JpaRepository<VideoView, UUID> {

    long countByUserIdAndVideoItemId(UUID userId, UUID videoItemId);

    /** The first time this student opened the video. */
    Optional<VideoView> findTopByUserIdAndVideoItemIdOrderByViewedAtAsc(UUID userId, UUID videoItemId);

    Optional<VideoView> findTopByUserIdAndVideoItemIdOrderByViewedAtDesc(UUID userId, UUID videoItemId);
}
