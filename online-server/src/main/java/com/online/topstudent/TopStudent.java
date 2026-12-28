package com.online.topstudent;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.DynamicUpdate;

import java.time.Instant;
import java.util.UUID;

/** One of the teacher's top students, shown on the landing page. Not an account. */
@Getter
@Setter
@Entity
@DynamicUpdate // hiding someone must not write back a name a colleague changed meanwhile
@Table(name = "top_student")
public class TopStudent {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(nullable = false)
    private String name;

    /** Hidden students stay in the dashboard but not on the landing page. */
    @Column(nullable = false)
    private boolean active = true;

    /** Version of the photo. */
    @Column(name = "photo_updated_at", nullable = false)
    private Instant photoUpdatedAt = Instant.now();

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();
}
