package com.online.center;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/** A place the teacher teaches in, introduced on the landing page. */
@Getter
@Setter
@Entity
@Table(name = "center")
public class Center {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(nullable = false)
    private String name;

    @Column(nullable = false)
    private String address;

    /** Always an https link to Google Maps (see {@link MapLink}). */
    @Column(name = "map_url", nullable = false)
    private String mapUrl;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    /** A hidden center, and its times, stay in the dashboard but not on the landing page. */
    @Column(nullable = false)
    private boolean active = true;

    /** Version of the photo; null = none. */
    @Column(name = "photo_updated_at")
    private Instant photoUpdatedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();
}
