package com.online.offer.repository;

import com.online.offer.entity.Offer;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface OfferRepository extends JpaRepository<Offer, UUID> {

    @Query("""
            select o from Offer o
            where (:q is null or :q = '' or lower(o.name) like lower(concat('%', :q, '%')))
              and (:gradeId is null or o.gradeId = :gradeId)
              and (:status is null or :status = '' or o.status = :status)
            """)
    Page<Offer> search(@Param("q") String q, @Param("gradeId") UUID gradeId,
                       @Param("status") String status, Pageable pageable);

    List<Offer> findByGradeIdAndStatusOrderByCreatedAtDesc(UUID gradeId, String status);

    boolean existsBySlugIgnoreCase(String slug);
}
