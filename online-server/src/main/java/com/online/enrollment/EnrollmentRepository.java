package com.online.enrollment;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface EnrollmentRepository extends JpaRepository<Enrollment, UUID> {

    boolean existsByUserIdAndLectureIdAndStatus(UUID userId, UUID lectureId, String status);

    long countByUserIdAndStatus(UUID userId, String status);

    Optional<Enrollment> findByUserIdAndLectureId(UUID userId, UUID lectureId);

    List<Enrollment> findByUserIdAndStatus(UUID userId, String status);

    List<Enrollment> findByLectureIdAndStatus(UUID lectureId, String status);

    org.springframework.data.domain.Page<Enrollment> findByLectureIdAndStatusOrderByCreatedAtDesc(
            UUID lectureId, String status, Pageable page);

    List<Enrollment> findByUserIdOrderByCreatedAtDesc(UUID userId);

    /* ── Dashboard aggregates ── */

    long countByStatus(String status);

    @Query("select e.source, count(e) from Enrollment e where e.status = 'active' group by e.source")
    List<Object[]> countActiveBySource();

    @Query("select e.lectureId, count(e) from Enrollment e where e.status = 'active' group by e.lectureId order by count(e) desc")
    List<Object[]> topActiveLectures(Pageable pageable);
}
