package com.online.offer.repository;

import com.online.offer.entity.OfferLecture;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface OfferLectureRepository extends JpaRepository<OfferLecture, OfferLecture.Key> {

    List<OfferLecture> findByOfferId(UUID offerId);

    @Modifying
    @Query("delete from OfferLecture ol where ol.offerId = :offerId")
    void deleteByOfferId(@Param("offerId") UUID offerId);

    @Query("select ol.offerId, count(ol) from OfferLecture ol where ol.offerId in :ids group by ol.offerId")
    List<Object[]> countByOfferIds(@Param("ids") List<UUID> ids);
}
