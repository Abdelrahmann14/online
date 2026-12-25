package com.online.team;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.util.UUID;

/** A team member's photo: already re-encoded, safe-to-serve JPEG bytes. */
@Getter
@Setter
@Entity
@Table(name = "team_photo")
public class TeamPhoto {

    @Id
    @Column(name = "member_id")
    private UUID memberId;

    @Column(nullable = false)
    private byte[] image;

    @Column(name = "content_type", nullable = false)
    private String contentType;
}
