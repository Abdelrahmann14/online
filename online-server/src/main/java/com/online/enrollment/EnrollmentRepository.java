package com.online.enrollment;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface EnrollmentRepository extends JpaRepository<Enrollment, UUID> {

    boolean existsByUserIdAndLectureIdAndStatus(UUID userId, UUID lectureId, String status);

    long countByUserIdAndStatus(UUID userId, String status);

    Optional<Enrollment> findByUserIdAndLectureId(UUID userId, UUID lectureId);

    List<Enrollment> findByUserIdAndStatus(UUID userId, String status);

    org.springframework.data.domain.Page<Enrollment> findByLectureIdAndStatusOrderByCreatedAtDesc(
            UUID lectureId, String status, Pageable page);

    List<Enrollment> findByUserIdOrderByCreatedAtDesc(UUID userId);

    /** Whether the offer this code opened holds the lecture today. */
    @Query(value = """
            select exists (select 1 from voucher v join offer_lecture ol on ol.offer_id = v.offer_id
                           where v.id = :voucherId and ol.lecture_id = :lectureId)""", nativeQuery = true)
    boolean offerHolds(@Param("voucherId") UUID voucherId, @Param("lectureId") UUID lectureId);
}
