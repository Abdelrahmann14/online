package com.online.catalog.grade;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.DynamicUpdate;

import java.util.UUID;

/**
 * A grade/class the super admin defines freely (label as written), optionally
 * grouped under a free-text stage (e.g. "المرحلة الثانوية"). Courses, offers,
 * students and vouchers point at it.
 */
@Getter
@Setter
@Entity
@DynamicUpdate // renaming a grade must not write back an order somebody changed meanwhile
@Table(name = "grade")
public class Grade {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(name = "label_ar", nullable = false)
    private String labelAr;

    /** Group heading shown above the grade (signup, landing). Null = ungrouped. */
    private String stage;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    @Column(nullable = false)
    private boolean active = true;
}
