package com.online.catalog.material;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface MaterialRepository extends JpaRepository<Material, UUID> {

    /** Files uploaded at the same moment may share a sort order: then the older first, always the same way. */
    @Query("select m from Material m where m.lectureId = :lectureId order by m.sortOrder, m.createdAt, m.id")
    List<Material> findByLectureIdOrderBySortOrderAsc(@Param("lectureId") UUID lectureId);

    @Query("select coalesce(max(m.sortOrder), -1) from Material m where m.lectureId = :lectureId")
    int maxSortOrder(@Param("lectureId") UUID lectureId);

    @Query("select m.storageKey from Material m where m.lectureId in :lectureIds")
    List<String> storageKeys(@Param("lectureIds") Collection<UUID> lectureIds);
}
