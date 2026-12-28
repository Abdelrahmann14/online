package com.online.topstudent;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface TopStudentRepository extends JpaRepository<TopStudent, UUID> {
    List<TopStudent> findAllByOrderByCreatedAtAscIdAsc();
    List<TopStudent> findByActiveTrueOrderByCreatedAtAscIdAsc();
}
