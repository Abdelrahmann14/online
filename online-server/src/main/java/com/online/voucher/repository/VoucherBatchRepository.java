package com.online.voucher.repository;

import com.online.voucher.entity.VoucherBatch;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface VoucherBatchRepository extends JpaRepository<VoucherBatch, UUID> {
    List<VoucherBatch> findAllByOrderByCreatedAtDesc();

    org.springframework.data.domain.Page<VoucherBatch> findAllByOrderByCreatedAtDesc(org.springframework.data.domain.Pageable page);
}
