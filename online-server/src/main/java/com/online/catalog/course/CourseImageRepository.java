package com.online.catalog.course;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface CourseImageRepository extends JpaRepository<CourseImage, UUID> {
}
