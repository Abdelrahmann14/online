package com.online.signupform;

import com.online.common.entity.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

/**
 * One teacher-configured input on the public signup form; answers live in
 * user_field_value. Core account fields (name, email, password, phone, grade,
 * gender) are NOT rows: they are hard-wired and always required.
 */
@Getter
@Setter
@Entity
@Table(name = "signup_field")
public class SignupField extends BaseEntity {

    @Column(name = "field_key", nullable = false, updatable = false)
    private String fieldKey;

    @Column(nullable = false)
    private String label;

    @Column(nullable = false)
    private String type;

    private String placeholder;

    @Column(name = "help_text")
    private String helpText;

    /** JSON array of choice strings (select / radio / multiselect). */
    private String options;

    @Column(name = "min_value")
    private Integer minValue;

    @Column(name = "max_value")
    private Integer maxValue;

    @Column(nullable = false)
    private boolean required = true;

    @Column(nullable = false)
    private boolean enabled = true;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;
}
