package com.online.center;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;

/** One group's weekly time in a center: the same hours on one day or more. */
@Getter
@Setter
@Entity
@Table(name = "center_time")
public class CenterTime {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(name = "center_id", nullable = false)
    private UUID centerId;

    @Column(name = "grade_id", nullable = false)
    private UUID gradeId;

    /** One bit per day, Saturday first. */
    @Column(nullable = false)
    private short days;

    /** Minutes after midnight on Cairo's clock. */
    @Column(name = "start_minute", nullable = false)
    private short startMinute;

    @Column(name = "end_minute", nullable = false)
    private short endMinute;

    /** e.g. "مجموعة البنات". Optional. */
    private String note;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    /** 0 = Saturday ... 6 = Friday, in order. */
    public List<Integer> dayList() {
        return IntStream.range(0, 7).filter(d -> (days & 1 << d) != 0).boxed().toList();
    }

    public void setDayList(List<Integer> list) {
        int bits = 0;
        for (int d : list) bits |= 1 << d;
        days = (short) bits;
    }
}
