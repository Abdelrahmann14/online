package com.online.video;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface VideoCompletionRepository extends JpaRepository<VideoCompletion, VideoCompletion.Key> {

    boolean existsByUserIdAndVideoItemId(UUID userId, UUID videoItemId);

    long countByUserId(UUID userId);
}
