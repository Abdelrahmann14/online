package com.online.center;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface CenterPhotoRepository extends JpaRepository<CenterPhoto, UUID> {
}
