package com.online.exam.repository;

import com.online.exam.entity.QuizAttempt;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface QuizAttemptRepository extends JpaRepository<QuizAttempt, UUID> {

    long countByUserIdAndExamItemId(UUID userId, UUID examItemId);

    boolean existsByUserIdAndExamItemIdAndStatusIn(UUID userId, UUID examItemId, List<String> statuses);

    List<QuizAttempt> findByUserIdOrderByStartedAtDesc(UUID userId);

    List<QuizAttempt> findByUserIdAndExamItemIdOrderByAttemptNoDesc(UUID userId, UUID examItemId);

    /** One user's attempts on several exams at once (a lecture's content page). */
    List<QuizAttempt> findByUserIdAndExamItemIdIn(UUID userId, List<UUID> examItemIds);

    List<QuizAttempt> findByUserIdAndStatusOrderByStartedAtDesc(UUID userId, String status);

    boolean existsByExamItemId(UUID examItemId);

    /** Held to the end of the transaction: two starts of one exam by one student
     *  (a double click, two tabs) run one after the other. */
    @Query(value = "select 1 from pg_advisory_xact_lock(hashtext(:key))", nativeQuery = true)
    Integer lockStart(@Param("key") String key);

    /**
     * Takes or keeps the running attempt for one device: 1 when it is that
     * device's now, 0 when another one has it open. One statement, so two
     * devices asking at once cannot both get it.
     */
    @Modifying
    @Query(value = """
            update quiz_attempt set device_key = :device, device_seen_at = now()
            where id = :id and (device_key is null or device_key = :device
                or device_seen_at < now() - make_interval(secs => :silentSeconds))""", nativeQuery = true)
    int holdDevice(@Param("id") UUID id, @Param("device") String device, @Param("silentSeconds") int silentSeconds);

    // distinct exams with at least one finished attempt (submitted or timed out)
    @Query("select count(distinct a.examItemId) from QuizAttempt a where a.userId = :userId and a.status in ('submitted', 'expired')")
    long countCompletedExams(@Param("userId") UUID userId);

    /** Average over finished attempts whose result the student may already see. */
    @Query("""
            select avg(a.scorePct) from QuizAttempt a, Exam e
            where e.lectureItemId = a.examItemId and a.userId = :userId
              and a.status in ('submitted', 'expired') and a.scorePct is not null
              and (e.resultMode = 'on_submit' or (e.resultMode = 'at_time' and e.resultAt <= :now))""")
    Double averageVisibleScore(@Param("userId") UUID userId, @Param("now") Instant now);

    /** Timed in-progress attempts past deadline + 60s grace (for the sweeper).
     *  The duration is the attempt's own (snapshot, V34), not the live exam's. */
    @Query(value = """
            select a.id from quiz_attempt a join exam e on e.lecture_item_id = a.exam_item_id
            cross join lateral (select coalesce((a.snapshot->>'duration_minutes')::int, e.duration_minutes) as mins) d
            where a.status = 'in_progress' and d.mins > 0
              and a.started_at + make_interval(mins => d.mins) + interval '60 seconds' < now()""",
            nativeQuery = true)
    List<UUID> findOverdueIds();
}
