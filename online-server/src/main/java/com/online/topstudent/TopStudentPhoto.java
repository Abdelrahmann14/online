package com.online.topstudent;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.util.UUID;

/** A top student's photo: already re-encoded, safe-to-serve JPEG bytes. */
@Getter
@Setter
@Entity
@Table(name = "top_student_photo")
public class TopStudentPhoto {

    @Id
    @Column(name = "student_id")
    private UUID studentId;

    @Column(nullable = false)
    private byte[] image;
}
