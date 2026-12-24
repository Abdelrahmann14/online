package com.online.exam.repository;

import com.online.exam.entity.Question;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface QuestionRepository extends JpaRepository<Question, UUID> {

    List<Question> findByExamItemIdOrderBySortOrderAsc(UUID examItemId);

    long countByExamItemId(UUID examItemId);

    @Query("select coalesce(max(q.sortOrder), -1) from Question q where q.examItemId = :examItemId")
    int maxSortOrder(@Param("examItemId") UUID examItemId);

    /* The image column is not mapped on the entity: written/cleared here only. */

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "update question set image = :image, image_type = :type, image_updated_at = :at, "
            + "version = version + 1 where id = :id", nativeQuery = true)
    int setImage(@Param("id") UUID id, @Param("image") byte[] image, @Param("type") String type,
                 @Param("at") Instant at);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "update question set image = null, image_type = null, image_updated_at = null, "
            + "version = version + 1 where id = :id", nativeQuery = true)
    int clearImage(@Param("id") UUID id);
}
