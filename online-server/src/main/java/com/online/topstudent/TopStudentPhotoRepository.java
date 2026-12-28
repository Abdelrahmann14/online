package com.online.topstudent;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface TopStudentPhotoRepository extends JpaRepository<TopStudentPhoto, UUID> {
}
