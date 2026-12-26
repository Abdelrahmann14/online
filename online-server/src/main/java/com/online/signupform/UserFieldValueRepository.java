package com.online.signupform;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface UserFieldValueRepository extends JpaRepository<UserFieldValue, UserFieldValue.Key> {

    List<UserFieldValue> findByUserId(UUID userId);

    List<UserFieldValue> findByUserIdIn(java.util.Collection<UUID> userIds);

    long countByFieldId(UUID fieldId);

    /** [fieldId, count] per field: how many students answered it. */
    @Query("select v.fieldId, count(v) from UserFieldValue v group by v.fieldId")
    List<Object[]> countByField();
}
