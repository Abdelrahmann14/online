package com.online.team;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface TeamPhotoRepository extends JpaRepository<TeamPhoto, UUID> {
}
