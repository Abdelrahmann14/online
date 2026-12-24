package com.online.offer.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/** An offer's cover picture: already re-encoded, safe-to-serve JPEG bytes. */
@Getter
@Setter
@Entity
@Table(name = "offer_image")
public class OfferImage {

    @Id
    @Column(name = "offer_id")
    private UUID offerId;

    @Column(nullable = false)
    private byte[] image;

    @Column(name = "content_type", nullable = false)
    private String contentType;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();
}
