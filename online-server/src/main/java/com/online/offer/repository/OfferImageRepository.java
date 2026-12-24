package com.online.offer.repository;

import com.online.offer.entity.OfferImage;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface OfferImageRepository extends JpaRepository<OfferImage, UUID> {
}
