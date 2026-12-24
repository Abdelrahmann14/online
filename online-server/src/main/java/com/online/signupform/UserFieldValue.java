package com.online.signupform;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/** A student's answer to one custom signup field. PK (user_id, field_id). */
@Getter
@Setter
@Entity
@Table(name = "user_field_value")
@IdClass(UserFieldValue.Key.class)
public class UserFieldValue {

    @Id
    @Column(name = "user_id")
    private UUID userId;

    @Id
    @Column(name = "field_id")
    private UUID fieldId;

    /** As typed; multiselect = JSON array; checkbox = "true". */
    @Column(nullable = false)
    private String value;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    public static class Key implements Serializable {
        private UUID userId;
        private UUID fieldId;

        public Key() {}

        public Key(UUID userId, UUID fieldId) {
            this.userId = userId;
            this.fieldId = fieldId;
        }

        @Override
        public boolean equals(Object o) {
            if (this == o) return true;
            if (!(o instanceof Key key)) return false;
            return Objects.equals(userId, key.userId) && Objects.equals(fieldId, key.fieldId);
        }

        @Override
        public int hashCode() {
            return Objects.hash(userId, fieldId);
        }
    }
}
