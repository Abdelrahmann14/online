package com.online.user.repository;

import com.online.user.entity.AppUser;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Member search (searchIds) lives in {@link UserSearchRepository}. */
public interface UserRepository extends JpaRepository<AppUser, UUID>, UserSearchRepository {

    // Explicit lower() = lower(): the derived IgnoreCase form compares upper()
    // and can't use the unique index on lower(email) (V5), so every login and
    // signup scanned app_user.
    @EntityGraph(attributePaths = {"roles", "roles.permissions", "directPermissions"})
    @Query("select u from AppUser u where lower(u.email) = lower(:email)")
    Optional<AppUser> findByEmailIgnoreCase(@Param("email") String email);

    @EntityGraph(attributePaths = {"roles", "roles.permissions", "directPermissions"})
    Optional<AppUser> findWithAuthoritiesById(UUID id);

    @Query("select case when count(u) > 0 then true else false end from AppUser u where lower(u.email) = lower(:email)")
    boolean existsByEmailIgnoreCase(@Param("email") String email);

    @Query("select distinct u from AppUser u left join fetch u.roles where u.id in :ids")
    List<AppUser> findAllWithRolesByIdIn(@Param("ids") List<UUID> ids);

    @Query("select count(distinct u) from AppUser u join u.roles r where r.name = :role")
    long countByRoleName(@Param("role") String role);

    @Query("select count(distinct u) from AppUser u join u.roles r where r.name = :role and u.status = 'active'")
    long countActiveByRoleName(@Param("role") String role);
}
