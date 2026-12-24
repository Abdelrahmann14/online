package com.online.offer.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.io.Serializable;
import java.util.Objects;
import java.util.UUID;

/** Offer↔Lecture bundle membership. */
@Getter
@Setter
@Entity
@Table(name = "offer_lecture")
@IdClass(OfferLecture.Key.class)
public class OfferLecture {

    @Id
    @Column(name = "offer_id")
    private UUID offerId;

    @Id
    @Column(name = "lecture_id")
    private UUID lectureId;

    public OfferLecture() {}

    public OfferLecture(UUID offerId, UUID lectureId) {
        this.offerId = offerId;
        this.lectureId = lectureId;
    }

    public static class Key implements Serializable {
        private UUID offerId;
        private UUID lectureId;

        public Key() {}

        public Key(UUID offerId, UUID lectureId) {
            this.offerId = offerId;
            this.lectureId = lectureId;
        }

        @Override
        public boolean equals(Object o) {
            if (this == o) return true;
            if (!(o instanceof Key k)) return false;
            return Objects.equals(offerId, k.offerId) && Objects.equals(lectureId, k.lectureId);
        }

        @Override
        public int hashCode() {
            return Objects.hash(offerId, lectureId);
        }
    }
}
