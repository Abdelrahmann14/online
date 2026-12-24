package com.online.video.feedback;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/** One message of a private (student, video) thread with the staff. */
@Getter
@Setter
@Entity
@Table(name = "video_comment")
public class VideoComment {

    @Id
    private UUID id = UUID.randomUUID();

    /** The student the thread belongs to (also on staff replies). */
    @Column(name = "student_id", nullable = false)
    private UUID studentId;

    @Column(name = "video_item_id", nullable = false)
    private UUID videoItemId;

    @Column(name = "author_id")
    private UUID authorId;

    @Column(name = "from_staff", nullable = false)
    private boolean fromStaff;

    @Column(nullable = false)
    private String body;

    @Column(name = "at_seconds")
    private Integer atSeconds;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "staff_read_at")
    private Instant staffReadAt;

    @Column(name = "student_read_at")
    private Instant studentReadAt;
}
