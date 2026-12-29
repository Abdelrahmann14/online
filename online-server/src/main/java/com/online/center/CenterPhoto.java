package com.online.center;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.util.UUID;

/** A center's photo: already re-encoded, safe-to-serve JPEG bytes. */
@Getter
@Setter
@Entity
@Table(name = "center_photo")
public class CenterPhoto {

    @Id
    @Column(name = "center_id")
    private UUID centerId;

    @Column(nullable = false)
    private byte[] image;
}
