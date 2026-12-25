package com.online.team;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/** Someone on the teacher's team, introduced on the landing page. */
@Getter
@Setter
@Entity
@Table(name = "team_member")
public class TeamMember {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(nullable = false)
    private String name;

    /** What they do, e.g. "مسؤول المتابعة". Optional. */
    private String job;

    @Column(nullable = false)
    private String bio;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    /** Hidden people stay in the dashboard but not on the landing page. */
    @Column(nullable = false)
    private boolean active = true;

    /** Version of the photo; null = none yet. */
    @Column(name = "photo_updated_at")
    private Instant photoUpdatedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();
}
