package com.online.catalog.browse;

import com.online.exam.entity.QuizAttempt;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

/** What the course and lecture pages need to know about one student, counted in the database. */
interface StudentProgressRepository extends Repository<QuizAttempt, UUID> {

    /**
     * Rows of [examItemId, tries, those that count as taken, those passed]; an
     * exam never tried is absent. Counted, not loaded: every attempt carries a
     * copy of its whole exam.
     */
    @Query("""
            select a.examItemId, count(a),
                   sum(case when a.status in :taken then 1 else 0 end),
                   sum(case when a.passed = true then 1 else 0 end)
            from QuizAttempt a
            where a.userId = :userId and a.examItemId in :examIds
            group by a.examItemId""")
    List<Object[]> examTries(@Param("userId") UUID userId, @Param("examIds") Collection<UUID> examIds,
                              @Param("taken") Collection<String> taken);

    /** Rows of [courseId, count]: the student's open lectures among those the course shows now. */
    @Query("""
            select l.courseId, count(l) from Enrollment e, Lecture l
            where l.id = e.lectureId and e.userId = :userId and e.status = 'active'
              and l.status = 'active' and l.courseId in :courseIds
            group by l.courseId""")
    List<Object[]> openLectures(@Param("userId") UUID userId, @Param("courseIds") Collection<UUID> courseIds);
}
