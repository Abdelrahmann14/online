package com.online.signupform;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface SignupFieldRepository extends JpaRepository<SignupField, UUID> {

    List<SignupField> findAllByOrderBySortOrderAscCreatedAtAsc();

    List<SignupField> findByEnabledTrueOrderBySortOrderAscCreatedAtAsc();

    @Query("select coalesce(max(f.sortOrder), 0) from SignupField f")
    int maxSortOrder();
}
