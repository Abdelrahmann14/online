package com.online.center;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CenterTimeRepository extends JpaRepository<CenterTime, UUID> {
    List<CenterTime> findAllByOrderByStartMinuteAscCreatedAtAsc();
    long countByCenterId(UUID centerId);

    /** Held until the change is saved: two people changing one time take turns. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from CenterTime t where t.id = :id")
    Optional<CenterTime> findByIdForUpdate(@Param("id") UUID id);
}
