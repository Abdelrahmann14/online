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

    /**
     * Whether a device (alias s) is still signed in to its active account (alias
     * u). A new password signs every device out, and the app reports the address
     * again on every opening and after signing in: one not reported since then is
     * a phone that may be in other hands, and gets nothing.
     */
    String SIGNED_IN = "u.status = 'active' and (u.sessions_valid_after is null or s.last_seen_at >= u.sessions_valid_after)";

    /** The devices an account is signed in on, the last used first. */
    @Query(value = "select s.* from push_subscription s join app_user u on u.id = s.user_id"
            + " where s.user_id = :userId and " + SIGNED_IN + " order by s.last_seen_at desc", nativeQuery = true)
    List<PushSubscription> signedIn(@Param("userId") UUID userId);

    /** Who gets the bell's «جديد»: active accounts with a grade (students), never staff or suspended ones. */
    @Query(value = "select distinct s.user_id from push_subscription s join app_user u on u.id = s.user_id"
            + " where u.grade_id is not null and " + SIGNED_IN, nativeQuery = true)
    List<UUID> subscribedStudents();

    /** Staff who hear of a student's question: whoever may read them, but not the one who asked. */
    @Query(value = """
            select distinct s.user_id
            from push_subscription s
            join app_user u on u.id = s.user_id
            where s.user_id <> :student
              and (exists (select 1 from user_role ur
                           join role_permission rp on rp.role_id = ur.role_id
                           join permission p on p.id = rp.permission_id
                           where ur.user_id = s.user_id and p.code = 'read:comments')
                or exists (select 1 from user_permission up
                           join permission p on p.id = up.permission_id
                           where up.user_id = s.user_id and p.code = 'read:comments'))
              and\s""" + SIGNED_IN, nativeQuery = true)
    List<UUID> subscribedStaff(@Param("student") UUID student);

    /**
     * Stores one browser's address, or moves it to this account, in one
     * statement: two tabs reporting the same address at the same moment both
     * succeed. A device that changes hands starts from now (notices_until):
     * the new account's older notices are already in its bell.
     *
     * Seen "now", but never before the account's last password change: whoever
     * reports it is signed in, even when the two clocks (this server's and the
     * database's) are a moment apart.
     */
    @Modifying
    @Query(value = """
            insert into push_subscription (user_id, endpoint, p256dh, auth, last_seen_at)
            values (:userId, :endpoint, :p256dh, :auth,
                    greatest(now(), (select sessions_valid_after from app_user where id = :userId)))
            on conflict (endpoint) do update
            set user_id       = excluded.user_id,
                p256dh        = excluded.p256dh,
                auth          = excluded.auth,
                last_seen_at  = excluded.last_seen_at,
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

    /** Drops an account's devices that a new password signed out; one that signs in again reports itself anew. */
    @Modifying
    @Query(value = """
            delete from push_subscription s using app_user u
            where s.user_id = :userId and u.id = s.user_id and s.last_seen_at < u.sessions_valid_after""", nativeQuery = true)
    int deleteSignedOut(@Param("userId") UUID userId);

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
