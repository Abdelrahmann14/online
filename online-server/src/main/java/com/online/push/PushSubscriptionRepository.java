package com.online.push;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface PushSubscriptionRepository extends JpaRepository<PushSubscription, UUID> {

    /** Newest first, so the ones past the cap are the ones left at the end. */
    List<PushSubscription> findByUserIdOrderByLastSeenAtDesc(UUID userId);

    /** Who gets the bell's «جديد»: active accounts with a grade (students), never staff or suspended ones. */
    @Query(value = """
            select distinct s.user_id
            from push_subscription s
            join app_user u on u.id = s.user_id
            where u.status = 'active' and u.grade_id is not null""", nativeQuery = true)
    List<UUID> subscribedStudents();

    /**
     * Stores one browser's address, or moves it to this account, in one
     * statement: two tabs reporting the same address at the same moment both
     * succeed. A device that changes hands starts from now (notices_until):
     * the new account's older notices are already in its bell.
     */
    @Modifying
    @Query(value = """
            insert into push_subscription (user_id, endpoint, p256dh, auth)
            values (:userId, :endpoint, :p256dh, :auth)
            on conflict (endpoint) do update
            set user_id       = excluded.user_id,
                p256dh        = excluded.p256dh,
                auth          = excluded.auth,
                last_seen_at  = now(),
                notices_until = case when push_subscription.user_id <> excluded.user_id then now()
                                     else push_subscription.notices_until end""", nativeQuery = true)
    int upsert(@Param("userId") UUID userId, @Param("endpoint") String endpoint,
               @Param("p256dh") String p256dh, @Param("auth") String auth);

    /** Drops an account's addresses past its {@code keep} most recently seen ones. */
    @Modifying
    @Query(value = """
            delete from push_subscription
            where user_id = :userId
              and id not in (select id from push_subscription
                             where user_id = :userId
                             order by last_seen_at desc
                             limit :keep)""", nativeQuery = true)
    int keepNewest(@Param("userId") UUID userId, @Param("keep") int keep);

    @Transactional
    @Modifying
    @Query("delete from PushSubscription s where s.endpoint = :endpoint and s.userId = :userId")
    int deleteMine(@Param("endpoint") String endpoint, @Param("userId") UUID userId);

    /** The push service said the address is gone for good. Runs off any transaction. */
    @Transactional
    @Modifying
    @Query("delete from PushSubscription s where s.endpoint = :endpoint")
    int deleteByEndpoint(@Param("endpoint") String endpoint);

    @Transactional
    @Modifying
    @Query("update PushSubscription s set s.noticesUntil = :until where s.id = :id and s.noticesUntil < :until")
    int advanceNotices(@Param("id") UUID id, @Param("until") Instant until);
}
