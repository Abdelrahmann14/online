package com.online.center;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CenterRepository extends JpaRepository<Center, UUID> {
    List<Center> findAllByOrderBySortOrderAscCreatedAtAsc();
    List<Center> findByActiveTrueOrderBySortOrderAscCreatedAtAsc();

    /** Held until the change is saved: two people changing one center take turns. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from Center c where c.id = :id")
    Optional<Center> findByIdForUpdate(@Param("id") UUID id);

    /** All of them, always taken in the same order, so two callers never wait on each other. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from Center c order by c.id")
    List<Center> findAllForUpdate();
}
