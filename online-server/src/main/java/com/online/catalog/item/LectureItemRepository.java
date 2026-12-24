package com.online.catalog.item;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface LectureItemRepository extends JpaRepository<LectureItem, UUID> {

    List<LectureItem> findByLectureIdOrderBySortOrderAsc(UUID lectureId);

    /** What students see: published items only, in order (drafts are invisible
     *  and never hold the sequence). */
    List<LectureItem> findByLectureIdAndPublishedAtIsNotNullOrderBySortOrderAsc(UUID lectureId);

    @Query("select coalesce(max(i.sortOrder), -1) from LectureItem i where i.lectureId = :lectureId")
    int maxSortOrder(@Param("lectureId") UUID lectureId);

    @Query("select min(i.sortOrder) from LectureItem i where i.lectureId = :lectureId")
    Integer minSortOrder(@Param("lectureId") UUID lectureId);

    /** Rows of [lectureId, type, count] of PUBLISHED items for the given lectures. */
    @Query("select i.lectureId, i.type, count(i) from LectureItem i where i.lectureId in :ids and i.publishedAt is not null group by i.lectureId, i.type")
    List<Object[]> typeCounts(@Param("ids") List<UUID> ids);

    /** Rows of [videoItemId, viewCount] of one user over the given items (unviewed ones are absent). */
    @Query("select v.videoItemId, count(v) from VideoView v where v.userId = :userId and v.videoItemId in :ids group by v.videoItemId")
    List<Object[]> viewCounts(@Param("userId") UUID userId, @Param("ids") List<UUID> ids);

    /** Which of the given items one user completed. */
    @Query("select c.videoItemId from VideoCompletion c where c.userId = :userId and c.videoItemId in :ids")
    List<UUID> completedIds(@Param("userId") UUID userId, @Param("ids") List<UUID> ids);

    /** The free preview is the lecture's FIRST item (lowest sort order), not
     *  "sort order 0": reorders may start from 1, which used to leave a
     *  lecture with no free item at all. */
    default boolean isPreview(LectureItem item) {
        Integer min = minSortOrder(item.getLectureId());
        return min != null && item.getSortOrder() == min;
    }
}
