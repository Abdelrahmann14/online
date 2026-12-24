package com.online.catalog.material;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface MaterialRepository extends JpaRepository<Material, UUID> {

    List<Material> findByLectureIdOrderBySortOrderAsc(UUID lectureId);

    @Query("select coalesce(max(m.sortOrder), -1) from Material m where m.lectureId = :lectureId")
    int maxSortOrder(@Param("lectureId") UUID lectureId);
}
