package com.online.catalog.course;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CourseRepository extends JpaRepository<Course, UUID> {

    /** {@code q}: "" = every name. locate, not like: a typed % or _ is looked for as it is. */
    @Query("""
            select c from Course c
            where (:q = '' or locate(lower(:q), lower(c.name)) > 0)
              and (:gradeId is null or c.gradeId = :gradeId)
              and (:status is null or :status = '' or c.status = :status)
              and (:type is null or :type = '' or c.type = :type)
            """)
    Page<Course> search(@Param("q") String q, @Param("gradeId") UUID gradeId,
                        @Param("status") String status, @Param("type") String type, Pageable pageable);

    /** Courses brought in together share their time: the id keeps their order the same every time. */
    @Query("select c from Course c where c.gradeId = :gradeId and c.status = :status order by c.createdAt desc, c.id desc")
    List<Course> findByGradeIdAndStatusOrderByCreatedAtDesc(@Param("gradeId") UUID gradeId, @Param("status") String status);

    @Query(value = "select id from course where id = :id for update", nativeQuery = true)
    Optional<UUID> lock(@Param("id") UUID id);

    // lecture counts for a set of courses: [courseId, count]
    @Query("select l.courseId, count(l) from Lecture l where l.courseId in :ids group by l.courseId")
    List<Object[]> lectureCounts(@Param("ids") List<UUID> ids);
}
