package com.online.exam.repository;

import com.online.exam.entity.Question;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface QuestionRepository extends JpaRepository<Question, UUID> {

    List<Question> findByExamItemIdOrderBySortOrderAsc(UUID examItemId);

    long countByExamItemId(UUID examItemId);

    /** The exam a question is in, without loading the question (so locking it afterwards reads it fresh). */
    @Query("select q.examItemId from Question q where q.id = :id")
    Optional<UUID> findExamItemId(@Param("id") UUID id);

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

    /* Pictures taken off a question that attempts may still show (V47). */

    @Modifying(flushAutomatically = true)
    @Query(value = "insert into question_image_old (question_id, version_ms, exam_item_id, image, image_type) "
            + "select id, :version, exam_item_id, image, image_type from question where id = :id and image is not null "
            + "on conflict do nothing", nativeQuery = true)
    int keepOldImage(@Param("id") UUID id, @Param("version") long version);

    interface OldImage {
        UUID getExamItemId();

        byte[] getImage();

        String getImageType();
    }

    @Query(value = "select exam_item_id as \"examItemId\", image as \"image\", image_type as \"imageType\" "
            + "from question_image_old where question_id = :id and version_ms = :version", nativeQuery = true)
    Optional<OldImage> findOldImage(@Param("id") UUID id, @Param("version") long version);
}
