package com.online.user.repository;

import com.online.common.util.PhoneNumbers;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.Query;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.support.PageableExecutionUtils;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Members search as native SQL, built from the filters actually given (so no
 * untyped null parameters reach Postgres). The text search is a UNION with one
 * branch per haystack, each written as the exact expression its trigram index
 * is built on, so every branch is an index scan instead of a scan of app_user:
 *   name   : lower(coalesce(first_name,'') || ' ' || coalesce(second_name,''))  (app_user_name_trgm_idx, V1)
 *   phone  : phone                                                              (app_user_phone_trgm_idx, V7)
 *   answers: user_field_value.value, ILIKE                                      (user_field_value_value_trgm_idx, V7)
 *   email  : email, ILIKE (emails are stored lowercased; trigram index on the raw column)
 */
public class UserSearchRepositoryImpl implements UserSearchRepository {

    private static final String MATCH = """
            select n.id from app_user n
             where lower(coalesce(n.first_name, '') || ' ' || coalesce(n.second_name, '')) like lower(:pattern)
            union
            select e.id from app_user e where e.email ilike :pattern
            union
            select p.id from app_user p where p.phone like :phonePattern
            union
            select v.user_id from user_field_value v where v.value ilike :pattern
            """;

    /** Sortable properties (entity name or column name) -> column. Anything else is ignored. */
    private static final Map<String, String> SORTABLE = Map.ofEntries(
            Map.entry("createdAt", "u.created_at"), Map.entry("created_at", "u.created_at"),
            Map.entry("userNo", "u.user_no"), Map.entry("user_no", "u.user_no"),
            Map.entry("firstName", "u.first_name"), Map.entry("first_name", "u.first_name"),
            Map.entry("secondName", "u.second_name"), Map.entry("second_name", "u.second_name"),
            Map.entry("email", "u.email"),
            Map.entry("status", "u.status"));

    @PersistenceContext
    private EntityManager em;

    @Override
    public Page<UUID> searchIds(String q, String status, String source, UUID gradeId, String gender, String role,
                                Instant from, Instant to, Pageable pageable) {
        StringBuilder where = new StringBuilder(" where true");
        Map<String, Object> params = new LinkedHashMap<>();
        if (from != null) {
            where.append(" and u.created_at >= :from");
            params.put("from", from);
        }
        if (to != null) {
            where.append(" and u.created_at < :to");
            params.put("to", to);
        }
        if (notBlank(status)) {
            where.append(" and u.status = :status");
            params.put("status", status);
        } else {
            // Signups waiting for (or refused by) staff are requests, not members yet.
            where.append(" and u.status in ('active', 'inactive')");
        }
        if (notBlank(source)) {
            where.append(" and u.signup_source = :source");
            params.put("source", source);
        }
        if (gradeId != null) {
            where.append(" and u.grade_id = :gradeId");
            params.put("gradeId", gradeId);
        }
        if (notBlank(gender)) {
            where.append(" and u.gender = :gender");
            params.put("gender", gender);
        }
        if (notBlank(role)) {
            where.append(" and exists (select 1 from user_role ur join role r on r.id = ur.role_id"
                    + " where ur.user_id = u.id and r.name = :role)");
            params.put("role", role);
        }
        String term = q == null ? "" : q.trim().replaceAll("\\s+", " "); // names are stored with single spaces
        if (!term.isEmpty()) {
            where.append(" and u.id in (").append(MATCH).append(")");
            params.put("pattern", contains(term));
            params.put("phonePattern", contains(phoneTerm(term)));
        }

        Query page = em.createNativeQuery("select u.id from app_user u" + where + orderBy(pageable.getSort()));
        params.forEach(page::setParameter);
        if (pageable.isPaged()) {
            page.setFirstResult((int) Math.min(pageable.getOffset(), Integer.MAX_VALUE));
            page.setMaxResults(pageable.getPageSize());
        }
        List<UUID> ids = ((List<?>) page.getResultList()).stream().map(UserSearchRepositoryImpl::uuid).toList();

        return PageableExecutionUtils.getPage(ids, pageable, () -> {
            Query count = em.createNativeQuery("select count(*) from app_user u" + where);
            params.forEach(count::setParameter);
            return ((Number) count.getSingleResult()).longValue();
        });
    }

    /** Whitelisted ORDER BY, newest first by default, id last so pages never overlap. */
    static String orderBy(Sort sort) {
        List<String> parts = new ArrayList<>();
        for (Sort.Order o : sort) {
            String column = SORTABLE.get(o.getProperty());
            if (column != null) parts.add(column + (o.isAscending() ? " asc" : " desc"));
        }
        if (parts.isEmpty()) parts.add("u.created_at desc");
        parts.add("u.id");
        return " order by " + String.join(", ", parts);
    }

    /**
     * What to look for among the phones, which are stored as 01xxxxxxxxx: a
     * number may be typed in Arabic digits, or pasted as "+20 101 234 5678".
     */
    public static String phoneTerm(String typed) {
        String digits = PhoneNumbers.asciiDigits(typed);
        String phone = digits.matches("[0-9+() -]+") ? PhoneNumbers.normalize(digits) : null;
        return phone == null ? digits : phone;
    }

    /** LIKE pattern for "has this text in it". */
    public static String contains(String text) {
        return "%" + escapeLike(text) + "%";
    }

    /** LIKE pattern text matched literally (Postgres' default escape is the backslash). */
    static String escapeLike(String s) {
        return s.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }

    private static UUID uuid(Object row) {
        return row instanceof UUID id ? id : UUID.fromString(row.toString());
    }
}
