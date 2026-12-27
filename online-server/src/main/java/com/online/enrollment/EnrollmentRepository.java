package com.online.enrollment;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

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
}
