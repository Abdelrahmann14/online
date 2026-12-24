package com.online.catalog.course;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/** A course's cover picture: already re-encoded, safe-to-serve JPEG bytes. */
@Getter
@Setter
@Entity
@Table(name = "course_image")
public class CourseImage {

    @Id
    @Column(name = "course_id")
    private UUID courseId;

    @Column(nullable = false)
    private byte[] image;

    @Column(name = "content_type", nullable = false)
    private String contentType;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();
}
