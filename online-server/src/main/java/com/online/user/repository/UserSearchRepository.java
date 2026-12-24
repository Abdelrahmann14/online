package com.online.user.repository;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

import java.time.Instant;
import java.util.UUID;

/** Members list search, as hand-written SQL (see UserSearchRepositoryImpl). */
public interface UserSearchRepository {

    /**
     * One page of member ids matching every given filter; null/blank = no
     * filter. Two-step so collection fetches don't force in-memory pagination:
     * page the ids here, then load that page's rows with roles.
     */
    Page<UUID> searchIds(String q, String status, String source, UUID gradeId, String gender, String role,
                         Instant from, Instant to, Pageable pageable);
}
