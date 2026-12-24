package com.online.video.feedback;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface VideoNoteRepository extends JpaRepository<VideoNote, UUID> {

    List<VideoNote> findByUserIdAndVideoItemIdOrderByCreatedAtAsc(UUID userId, UUID videoItemId);

    long countByUserIdAndVideoItemId(UUID userId, UUID videoItemId);
}
