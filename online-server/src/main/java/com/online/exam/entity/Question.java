package com.online.exam.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/** The image bytes (question.image) are deliberately NOT mapped: they are
 *  written/read by id only (QuestionRepository / ExamBuilderService), so
 *  loading an exam's questions never drags the pictures along. */
@Getter
@Setter
@Entity
@Table(name = "question")
public class Question {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(name = "exam_item_id", nullable = false)
    private UUID examItemId;

    /** May be blank for image-only questions. */
    private String text;

    @Column(nullable = false)
    private int points = 1;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    @Column(name = "image_type")
    private String imageType;

    /** Null = no image; otherwise the client's cache-busting version. */
    @Column(name = "image_updated_at")
    private Instant imageUpdatedAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Version
    private Long version;

    /** Has something to ask. A question still waiting for its picture (saved
     *  first, uploaded after) has neither text nor image: students never get it. */
    public boolean isAskable() {
        return imageUpdatedAt != null || (text != null && !text.isBlank());
    }
}
