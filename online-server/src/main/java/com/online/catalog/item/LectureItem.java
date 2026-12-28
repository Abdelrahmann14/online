package com.online.catalog.item;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.DynamicUpdate;

import java.time.Instant;
import java.util.UUID;

/** An ordered slot in a lecture. type = video | exam; the detail lives in the
 *  matching video/exam row keyed by this id. */
@Getter
@Setter
@Entity
@DynamicUpdate // publishing must not write back the place the item had before somebody reordered, nor the other way round
@Table(name = "lecture_item")
public class LectureItem {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(name = "lecture_id", nullable = false)
    private UUID lectureId;

    @Column(nullable = false)
    private String type;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    /** Null = draft: hidden from students, outside the item sequence, never
     *  announced. Otherwise when it was (last) published (V33). */
    @Column(name = "published_at")
    private Instant publishedAt;

    public boolean isPublished() {
        return publishedAt != null;
    }
}
