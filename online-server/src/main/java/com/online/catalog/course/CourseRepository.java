package com.online.catalog.course;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface CourseRepository extends JpaRepository<Course, UUID> {

    @Query("""
            select c from Course c
            where (:q is null or :q = '' or lower(c.name) like lower(concat('%', :q, '%')))
              and (:gradeId is null or c.gradeId = :gradeId)
              and (:status is null or :status = '' or c.status = :status)
              and (:type is null or :type = '' or c.type = :type)
            """)
    Page<Course> search(@Param("q") String q, @Param("gradeId") UUID gradeId,
                        @Param("status") String status, @Param("type") String type, Pageable pageable);

    List<Course> findByGradeIdAndStatusOrderByCreatedAtDesc(UUID gradeId, String status);

    // lecture counts for a set of courses: [courseId, count]
    @Query("select l.courseId, count(l) from Lecture l where l.courseId in :ids group by l.courseId")
    List<Object[]> lectureCounts(@Param("ids") List<UUID> ids);
}
