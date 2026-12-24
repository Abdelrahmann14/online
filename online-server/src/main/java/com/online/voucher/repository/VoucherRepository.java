package com.online.voucher.repository;

import com.online.voucher.entity.Voucher;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface VoucherRepository extends JpaRepository<Voucher, UUID> {

    /** Plain read (no lock): checking a code never spends it. */
    Optional<Voucher> findByCode(String code);

    /** Row-locked read for redeem: the unused->used transition happens under this
     *  lock, making double-spend impossible even under concurrent redeems. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select v from Voucher v where v.code = :code")
    Optional<Voucher> findByCodeForUpdate(@Param("code") String code);

    List<Voucher> findByBatchIdOrderByCreatedAtAsc(UUID batchId);

    long countByBatchIdAndStatus(UUID batchId, String status);

    @Query("select v.status, count(v) from Voucher v group by v.status")
    List<Object[]> countByStatusGrouped();
}
